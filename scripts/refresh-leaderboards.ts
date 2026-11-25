/**
 * Refreshes the Nest Watch zip-code leaderboards in Firestore.
 *
 * What it does:
 *   1. Pulls counts per zip code from NYC Open Data (HPD, DOB, 311).
 *   2. Pulls the number of homes (residential units) per zip from PLUTO,
 *      so counts can be shown as "per 1,000 homes".
 *   3. Builds the leaderboard lists (fewest, most, most improved) for
 *      Overall, HPD, DOB and 311. "Fewest" and "most" are built two ways:
 *      by rate (per 1,000 homes) and by total count.
 *   4. Writes one Firestore document per tab: leaderboards/{overall|hpd|dob|311}
 *
 * Run from the repo root:
 *   npx tsx scripts/refresh-leaderboards.ts          (fetch + write to Firestore)
 *   npx tsx scripts/refresh-leaderboards.ts --dry    (fetch + print, no write)
 *   npx tsx scripts/refresh-leaderboards.ts --thresholds
 *       (fetch + print how the cut-offs were calculated, no write)
 *
 * Environment variables on github:
 *   FIREBASE_SERVICE_ACCOUNT   service account key as a JSON string (used in GitHub Actions)
 *   GOOGLE_APPLICATION_CREDENTIALS   path to the key file (use this when running locally instead)
 *   SOCRATA_APP_TOKEN          optional, free NYC Open Data app token (fewer rate limits)
 *   FIRESTORE_COLLECTION       optional, defaults to "leaderboards"
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
} from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

const SOCRATA_BASE = "https://data.cityofnewyork.us/resource";

const DATASETS = {
  hpd: "wvxf-dwi5", // HPD Housing Maintenance Code Violations
  dob: "eabe-havv", // DOB Complaints Received
  c311: "erm2-nwe9", // 311 Service Requests (2010 to present)
  pluto: "64uk-42ks", // PLUTO: one row per tax lot, with number of homes
};

// Column names. needs modification if NYC open data changes col names.
const FIELDS = {
  hpd: {
    zip: "zip",
    borough: "boro",
    status: "violationstatus",
    date: "inspectiondate",
  },
  dob: { zip: "zip_code", status: "status", date: "date_entered" },
  c311: {
    zip: "incident_zip",
    borough: "borough",
    closed: "closed_date",
    date: "created_date",
  },
  pluto: { zip: "zipcode", units: "unitsres" },
};

const COLLECTION = process.env.FIRESTORE_COLLECTION ?? "leaderboards";

// How long to wait for one NYC Open Data request before giving up and trying
// again (in milliseconds). The big HPD and 311 queries can be slow, so this is
// generous. Change it with the QUERY_TIMEOUT_MS environment variable.
const QUERY_TIMEOUT_MS = Number(process.env.QUERY_TIMEOUT_MS ?? 600_000);

// How many rows each leaderboard card shows.
const TOP_N = 5;

// "Year over year" = the last 365 days vs the 365 days before that.
const WINDOW_DAYS = 365;

// 311 has every kind of complaint (noise, trash, rats...). To only count
// housing and building complaints, use e.g. ["HPD", "DOB"]. null = all of 311.
const THREE11_AGENCIES: string[] | null = null;

type SourceKey = "hpd" | "dob" | "c311";
const SOURCE_KEYS: SourceKey[] = ["hpd", "dob", "c311"];

// Which zips get ranked is decided by three cut-offs: minimum homes, minimum
// records in the last year, and minimum records in the year before. None of
// them is picked by hand. They are calculated from the data on every run
// (see "Working out the cut-offs from the data" below), so the rule stays the
// same even when the data changes.
//
// These two numbers are the only settings behind that calculation. Both are
// standard textbook values. To see how the results change if you pick other
// values, run:  npx tsx scripts/refresh-leaderboards.ts --thresholds
const THRESHOLD_SETTINGS = {
  // How far below the typical zip counts as "unusually low".
  // 1.5 is the standard outlier rule (Tukey fence). 3 is the "far out" version.
  fenceMultiplier: 1.5,

  // How sure we want to be that a change is real and not random noise.
  // 1.96 = 95% confident. (1.645 = 90%, 2.576 = 99%.)
  confidenceZ: 1.96,
};

const UNITS: Record<SourceKey, { one: string; many: string }> = {
  hpd: { one: "violation", many: "violations" },
  dob: { one: "complaint", many: "complaints" },
  c311: { one: "complaint", many: "complaints" },
};

// The script refuses to write if a tab ends up with fewer zips than this.
// It protects your leaderboards from a bad fetch.
const MIN_ZIPS_SANITY = 50;

// ---------------------------------------------------------------------------
// Types (these match LeaderboardRow in AreaLeaderboard.tsx)
// ---------------------------------------------------------------------------

type Trend = "up" | "down" | "flat";
type Breakdown = { hpd: number; dob: number; c311: number };

type LeaderboardRow = {
  rank: number;
  zip: string;
  name: string;
  value: string;
  detail?: string;
  trend?: Trend;
  breakdown?: Breakdown;
};

type MetricBoards = {
  fewest: LeaderboardRow[];
  most: LeaderboardRow[];
};

type BoardDoc = {
  rate: MetricBoards; // ranked per 1,000 homes
  count: MetricBoards; // ranked by total count
  improved: LeaderboardRow[]; // year-over-year change (same for both)
  zipCount: number;
};

type DocId = "overall" | "hpd" | "dob" | "311";
type Mode = "rate" | "count";

type Counts = { open: number; cur: number; prev: number };

type SourceResult = {
  counts: Map<string, Counts>;
  boroughVotes: Map<string, Map<string, number>>;
};

type ZipRow = {
  zip: string;
  borough?: string;
  units: number; // homes (residential units) from PLUTO
  hpd: Counts;
  dob: Counts;
  c311: Counts;
};

type Candidate = {
  zip: string;
  value: string;
  detail?: string;
  trend: Trend;
  breakdown?: Breakdown;
};

type Windows = {
  endMs: number;
  curStartMs: number;
  prevStartMs: number;
  endIso: string;
  curStartIso: string;
  prevStartIso: string;
};

type Row = Record<string, string | undefined>;

// The calculated cut-offs for one run.
type Thresholds = {
  minUnits: number; // fewest homes a zip can have and still be rated per 1,000 homes
  minRecent: Record<SourceKey, number>; // fewest records in the last 365 days
  minPrevious: Record<SourceKey, number>; // fewest records in the year before
  // How minPrevious was worked out (kept for the report):
  typicalChange: Record<SourceKey, number>; // median size of a yearly change (log scale)
  minPreviousCapped: Record<SourceKey, boolean>; // true if the safety cap was used
};

// ---------------------------------------------------------------------------
// Small helper functions
// ---------------------------------------------------------------------------

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function log(message: string) {
  console.log(`[${new Date().toISOString().slice(11, 19)}] ${message}`);
}

class NonRetryableError extends Error {}

// Only zips that belong to the five boroughs.
const NYC_ZIP = /^(100|101|102|103|104|111|112|113|114|116)\d{2}$|^1100[45]$/;

function normalizeZip(raw: string | undefined): string | null {
  const match = /^(\d{5})/.exec((raw ?? "").trim());
  return match && NYC_ZIP.test(match[1]) ? match[1] : null;
}

function toTitle(text: string) {
  return text.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function pctChange(c: Counts): number | null {
  return c.prev > 0 ? (c.cur - c.prev) / c.prev : null;
}

function trendFrom(pct: number | null): Trend {
  if (pct === null) return "flat";
  if (pct <= -0.05) return "down";
  if (pct >= 0.05) return "up";
  return "flat";
}

function formatPct(pct: number) {
  const rounded = Math.round(Math.abs(pct) * 100);
  return `${pct < 0 ? "−" : "+"}${rounded}% YoY`;
}

function formatCount(n: number, unit: { one: string; many: string }) {
  return `${n.toLocaleString("en-US")} ${n === 1 ? unit.one : unit.many}`;
}

function ratePer1000(count: number, units: number) {
  return units > 0 ? (count / units) * 1000 : 0;
}

function formatRate(rate: number) {
  return `${rate.toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} per 1,000 homes`;
}

function meanOf(values: (number | null)[]): number | null {
  const real = values.filter((v): v is number => v !== null);
  if (real.length === 0) return null;
  return real.reduce((a, b) => a + b, 0) / real.length;
}

// Turns raw numbers into a 0..1 position (0 = lowest, 1 = highest).
// Equal numbers share the same position.
function percentileRanks(entries: [string, number][]): Map<string, number> {
  const sorted = [...entries].sort((a, b) => a[1] - b[1]);
  const n = sorted.length;
  const result = new Map<string, number>();
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && sorted[j + 1][1] === sorted[i][1]) j++;
    const position = n > 1 ? (i + j) / 2 / (n - 1) : 0;
    for (let k = i; k <= j; k++) result.set(sorted[k][0], position);
    i = j + 1;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Time windows
// ---------------------------------------------------------------------------

function makeWindows(): Windows {
  const now = new Date();
  const DAY = 86_400_000;
  const endMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const curStartMs = endMs - WINDOW_DAYS * DAY;
  const prevStartMs = endMs - 2 * WINDOW_DAYS * DAY;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 19);
  return {
    endMs,
    curStartMs,
    prevStartMs,
    endIso: iso(endMs),
    curStartIso: iso(curStartMs),
    prevStartIso: iso(prevStartMs),
  };
}

// Reads "MM/DD/YYYY" text dates and ISO dates.
function parseDate(raw: string | undefined): number | null {
  if (!raw) return null;
  const us = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(raw);
  if (us) return Date.UTC(Number(us[3]), Number(us[1]) - 1, Number(us[2]));
  const time = Date.parse(/Z$|[+-]\d\d:\d\d$/.test(raw) ? raw : `${raw}Z`);
  return Number.isNaN(time) ? null : time;
}

// ---------------------------------------------------------------------------
// NYC Open Data (Socrata) requests
// ---------------------------------------------------------------------------

async function soql(
  dataset: string,
  params: Record<string, string>,
): Promise<Row[]> {
  const url = `${SOCRATA_BASE}/${dataset}.json?${new URLSearchParams(params)}`;
  const headers: Record<string, string> = {};
  if (process.env.SOCRATA_APP_TOKEN) {
    headers["X-App-Token"] = process.env.SOCRATA_APP_TOKEN;
  }

  let lastError: unknown;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(QUERY_TIMEOUT_MS),
      });
      if (res.ok) return (await res.json()) as Row[];

      const body = (await res.text()).slice(0, 300);
      const error = new Error(`${dataset} returned ${res.status}: ${body}`);
      // 429 (rate limited) and 5xx errors are worth retrying. Others are not.
      if (res.status !== 429 && res.status < 500) {
        throw new NonRetryableError(error.message);
      }
      lastError = error;
    } catch (err) {
      if (err instanceof NonRetryableError) throw err;
      lastError = err;
    }
    await sleep(2000 * attempt);
  }
  throw lastError;
}

// Reads every page of a result.
async function soqlAll(
  dataset: string,
  params: Record<string, string>,
  pageSize = 50_000,
): Promise<Row[]> {
  const all: Row[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await soql(dataset, {
      ...params,
      $limit: String(pageSize),
      $offset: String(offset),
    });
    for (const row of page) all.push(row);
    if (page.length < pageSize) return all;
  }
}

// Fails early, with a clear message, if a column name is wrong.
async function checkFields(label: string, dataset: string, fields: string[]) {
  try {
    await soql(dataset, { $select: fields.join(", "), $limit: "1" });
  } catch (err) {
    throw new Error(
      `${label}: could not read columns [${fields.join(", ")}] from dataset ${dataset}. ` +
        `Open the dataset on NYC Open Data, check the column names, and update FIELDS at the top of this file.\n` +
        `Original error: ${(err as Error).message}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Fetching each source
// ---------------------------------------------------------------------------

function newResult(): SourceResult {
  return { counts: new Map(), boroughVotes: new Map() };
}

function add(
  result: SourceResult,
  zip: string,
  field: keyof Counts,
  n: number,
  borough?: string,
) {
  const counts = result.counts.get(zip) ?? { open: 0, cur: 0, prev: 0 };
  counts[field] += n;
  result.counts.set(zip, counts);

  if (borough && borough.toLowerCase() !== "unspecified") {
    const votes = result.boroughVotes.get(zip) ?? new Map<string, number>();
    votes.set(borough, (votes.get(borough) ?? 0) + n);
    result.boroughVotes.set(zip, votes);
  }
}

// HPD and 311 both have a zip and a borough column, so they share this.
async function fetchByZipAndBorough(
  label: string,
  dataset: string,
  zipField: string,
  boroughField: string,
  jobs: Array<[keyof Counts, string]>,
): Promise<SourceResult> {
  const result = newResult();
  for (const [field, where] of jobs) {
    // Borough is only needed once (for the fallback names), so only the
    // "open" query asks for it. This makes the big date-range queries lighter.
    const withBorough = field === "open";
    const columns = withBorough ? `${zipField}, ${boroughField}` : zipField;

    log(`${label} ${field}: asking NYC Open Data...`);
    const startedAt = Date.now();
    const rows = await soqlAll(dataset, {
      $select: `${columns}, count(*) as n`,
      $where: where,
      $group: columns,
      $order: columns,
    });
    if (rows.length === 0) {
      throw new Error(
        `${label}: the "${field}" query returned no rows. Check FIELDS and the status values in this file.`,
      );
    }
    for (const row of rows) {
      const zip = normalizeZip(row[zipField]);
      if (zip) {
        add(
          result,
          zip,
          field,
          Number(row.n),
          withBorough ? row[boroughField] : undefined,
        );
      }
    }
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    log(`${label} ${field}: ${rows.length} groups in ${seconds}s`);
  }
  return result;
}

function fetchHpd(w: Windows) {
  const F = FIELDS.hpd;
  return fetchByZipAndBorough("HPD", DATASETS.hpd, F.zip, F.borough, [
    ["open", `${F.status} = 'Open'`],
    ["cur", `${F.date} >= '${w.curStartIso}' AND ${F.date} < '${w.endIso}'`],
    [
      "prev",
      `${F.date} >= '${w.prevStartIso}' AND ${F.date} < '${w.curStartIso}'`,
    ],
  ]);
}

function fetch311(w: Windows) {
  const F = FIELDS.c311;
  const agency = THREE11_AGENCIES
    ? ` AND agency in (${THREE11_AGENCIES.map((a) => `'${a}'`).join(", ")})`
    : "";
  return fetchByZipAndBorough("311", DATASETS.c311, F.zip, F.borough, [
    ["open", `${F.closed} IS NULL${agency}`],
    [
      "cur",
      `${F.date} >= '${w.curStartIso}' AND ${F.date} < '${w.endIso}'${agency}`,
    ],
    [
      "prev",
      `${F.date} >= '${w.prevStartIso}' AND ${F.date} < '${w.curStartIso}'${agency}`,
    ],
  ]);
}

// DOB is different: its date column may be stored as text ("MM/DD/YYYY"),
// which can't be compared with < and >. So the script checks which kind it
// is, pulls counts per zip per day, and sorts them into the two windows here.
async function fetchDob(w: Windows): Promise<SourceResult> {
  const F = FIELDS.dob;
  const result = newResult();

  const open = await soqlAll(DATASETS.dob, {
    $select: `${F.zip}, count(*) as n`,
    $where: `${F.status} = 'ACTIVE'`,
    $group: F.zip,
    $order: F.zip,
  });
  if (open.length === 0) {
    throw new Error(
      `DOB: no rows with ${F.status} = 'ACTIVE'. Check the status values in this file.`,
    );
  }
  for (const row of open) {
    const zip = normalizeZip(row[F.zip]);
    if (zip) add(result, zip, "open", Number(row.n));
  }
  log(`DOB open: ${open.length} groups`);

  const sample = await soql(DATASETS.dob, {
    $select: F.date,
    $where: `${F.date} IS NOT NULL`,
    $limit: "1",
  });
  const isText = /^\d{2}\/\d{2}\/\d{4}/.test(sample[0]?.[F.date] ?? "");
  log(
    `DOB date column looks like ${isText ? "text (MM/DD/YYYY)" : "a timestamp"}`,
  );

  const firstYear = new Date(w.prevStartMs).getUTCFullYear();
  const lastYear = new Date(w.endMs).getUTCFullYear();
  const years: number[] = [];
  for (let y = firstYear; y <= lastYear; y++) years.push(y);

  const where = isText
    ? years.map((y) => `${F.date} like '%/${y}'`).join(" OR ")
    : `${F.date} >= '${w.prevStartIso}' AND ${F.date} < '${w.endIso}'`;

  const rows = await soqlAll(DATASETS.dob, {
    $select: `${F.zip}, ${F.date}, count(*) as n`,
    $where: where,
    $group: `${F.zip}, ${F.date}`,
    $order: `${F.zip}, ${F.date}`,
  });

  let inWindow = 0;
  for (const row of rows) {
    const zip = normalizeZip(row[F.zip]);
    const time = parseDate(row[F.date]);
    if (!zip || time === null) continue;
    let field: "cur" | "prev" | null = null;
    if (time >= w.curStartMs && time < w.endMs) field = "cur";
    else if (time >= w.prevStartMs && time < w.curStartMs) field = "prev";
    if (field) {
      add(result, zip, field, Number(row.n));
      inWindow += Number(row.n);
    }
  }
  if (inWindow === 0) {
    throw new Error("DOB: no complaints fell inside the time windows.");
  }
  log(`DOB windows: ${rows.length} zip/day groups, ${inWindow} complaints`);
  return result;
}

// Number of homes (residential units) per zip, added up from PLUTO tax lots.
async function fetchUnits(): Promise<Map<string, number>> {
  const F = FIELDS.pluto;
  const rows = await soqlAll(DATASETS.pluto, {
    $select: `${F.zip}, sum(${F.units}) as units`,
    $group: F.zip,
    $order: F.zip,
  });
  if (rows.length === 0) {
    throw new Error("PLUTO: the homes-per-zip query returned no rows.");
  }

  const units = new Map<string, number>();
  for (const row of rows) {
    const zip = normalizeZip(row[F.zip]);
    const n = Number(row.units);
    if (zip && Number.isFinite(n)) units.set(zip, (units.get(zip) ?? 0) + n);
  }
  log(`PLUTO homes: ${units.size} zips`);
  return units;
}

// ---------------------------------------------------------------------------
// Joining the sources into one table
// ---------------------------------------------------------------------------

function topBorough(votes?: Map<string, number>): string | undefined {
  if (!votes) return undefined;
  let best: string | undefined;
  let bestN = -1;
  for (const [borough, n] of votes) {
    if (n > bestN) {
      best = borough;
      bestN = n;
    }
  }
  return best;
}

function buildTable(
  hpd: SourceResult,
  dob: SourceResult,
  c311: SourceResult,
  units: Map<string, number>,
): ZipRow[] {
  const zips = new Set<string>([
    ...hpd.counts.keys(),
    ...dob.counts.keys(),
    ...c311.counts.keys(),
  ]);
  const empty = (): Counts => ({ open: 0, cur: 0, prev: 0 });

  return [...zips].sort().map((zip) => ({
    zip,
    borough:
      topBorough(hpd.boroughVotes.get(zip)) ??
      topBorough(c311.boroughVotes.get(zip)),
    units: units.get(zip) ?? 0,
    hpd: hpd.counts.get(zip) ?? empty(),
    dob: dob.counts.get(zip) ?? empty(),
    c311: c311.counts.get(zip) ?? empty(),
  }));
}

// ---------------------------------------------------------------------------
// Working out the cut-offs from the data
// ---------------------------------------------------------------------------
//
// Why cut-offs exist: a zip with very few homes or very few records gives
// rates and percent changes that jump around from luck alone ("4 down to 2"
// is a 50% drop). So those zips are left off the boards.
//
// Why they are calculated: a number picked by hand (like "at least 50") is a
// choice someone made, and it can favor or hurt certain zips. These rules use
// the data itself, and the same rule is used for every zip.
//
// 1. MINIMUM HOMES (per zip)
//    A zip is "too small to rate" if its number of homes is an unusually low
//    outlier next to the other zips.
//    Rule: Tukey fence on the log scale:  exp( Q1 - k * IQR ), where Q1 is the
//    25th percentile of log(homes), IQR is the spread between the 25th and
//    75th percentiles, and k = fenceMultiplier. Logs are used because zip
//    sizes are lopsided (a few zips are very big).
//
// 2. MINIMUM RECENT RECORDS (per source: HPD, DOB, 311)
//    Same fence rule, applied to each source's records from the last 365 days.
//    Only zips that passed the homes cut-off are used to set the line, so
//    parks and airports cannot drag it down. This leaves out zips with
//    unusually little activity compared with similar zips.
//
// 3. MINIMUM PREVIOUS RECORDS (per source)
//    Used for "Most improved". Record counts behave like random counts, where
//    the typical wobble is about the square root of the count. For a change
//    from "previous" to "recent", the percent change is only trustworthy when
//    the wobble is smaller than the change we are trying to measure.
//      typical change (d) = median of |ln(recent / previous)| across zips
//      minimum previous   = 2 * (z / d)^2,  where z = confidenceZ
//    In words: "the previous year needs enough records that a typical-sized
//    change would show up as real at the chosen confidence level."
//    Safety cap: the cut-off is never allowed to leave fewer than
//    MIN_ZIPS_SANITY zips on the board. If the cap is used, it is reported.
//
// Limits to be aware of: the formula in (3) treats records as independent
// random events. Real violations come in clusters (one bad building can
// produce many), so the true wobble is somewhat bigger and the cut-off here
// is, if anything, a little low.

function quantile(sortedAscending: number[], q: number): number {
  if (sortedAscending.length === 0) return NaN;
  const position = (sortedAscending.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const fraction = position - lower;
  return (
    sortedAscending[lower] +
    (sortedAscending[upper] - sortedAscending[lower]) * fraction
  );
}

function median(values: number[]): number {
  return quantile(
    [...values].sort((a, b) => a - b),
    0.5,
  );
}

// Numbers below the returned value are unusually low outliers.
function lowFence(values: number[], k: number): number {
  const positive = values.filter((v) => v > 0);
  if (positive.length < 4) return 0; // too few zips to say what is "unusual"
  const logs = positive.map((v) => Math.log(v)).sort((a, b) => a - b);
  const q1 = quantile(logs, 0.25);
  const q3 = quantile(logs, 0.75);
  return Math.exp(q1 - k * (q3 - q1));
}

// Records the earlier year needs so a typical change can be told from noise.
function noiseThreshold(typicalChange: number, z: number): number {
  const d = Math.max(typicalChange, 0.01); // only avoids dividing by zero
  return Math.ceil(2 * (z / d) ** 2);
}

type ThresholdSettings = { fenceMultiplier: number; confidenceZ: number };

function deriveThresholds(
  table: ZipRow[],
  settings: ThresholdSettings = THRESHOLD_SETTINGS,
): Thresholds {
  const minUnits = Math.max(
    1,
    Math.ceil(
      lowFence(
        table.map((z) => z.units),
        settings.fenceMultiplier,
      ),
    ),
  );
  const residential = table.filter((z) => z.units >= minUnits);

  const minRecent = {} as Record<SourceKey, number>;
  const minPrevious = {} as Record<SourceKey, number>;
  const typicalChange = {} as Record<SourceKey, number>;
  const minPreviousCapped = {} as Record<SourceKey, boolean>;

  for (const key of SOURCE_KEYS) {
    minRecent[key] = Math.max(
      1,
      Math.ceil(
        lowFence(
          residential.map((z) => z[key].cur),
          settings.fenceMultiplier,
        ),
      ),
    );

    const changes = residential
      .filter((z) => z[key].cur > 0 && z[key].prev > 0)
      .map((z) => Math.abs(Math.log(z[key].cur / z[key].prev)));
    typicalChange[key] = changes.length > 0 ? median(changes) : 0;

    const derived = noiseThreshold(typicalChange[key], settings.confidenceZ);

    // Safety cap: keep at least MIN_ZIPS_SANITY zips on the board.
    const previousCounts = residential
      .map((z) => z[key].prev)
      .sort((a, b) => b - a);
    const cap = previousCounts[MIN_ZIPS_SANITY - 1] ?? 1;
    minPrevious[key] = Math.max(1, Math.min(derived, cap));
    minPreviousCapped[key] = derived > cap;
  }

  return { minUnits, minRecent, minPrevious, typicalChange, minPreviousCapped };
}

// What gets saved next to the leaderboards, so anyone reading the data can
// see exactly which cut-offs produced it.
function thresholdsForDoc(t: Thresholds) {
  return {
    method:
      "Tukey fence on log counts (homes, recent); Poisson noise rule (previous)",
    fenceMultiplier: THRESHOLD_SETTINGS.fenceMultiplier,
    confidenceZ: THRESHOLD_SETTINGS.confidenceZ,
    minUnits: t.minUnits,
    minRecent: t.minRecent,
    minPrevious: t.minPrevious,
  };
}

const sourceLabel = (key: SourceKey) =>
  key === "c311" ? "311" : key.toUpperCase();

function describe(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    min: sorted[0],
    q1: quantile(sorted, 0.25),
    median: quantile(sorted, 0.5),
    q3: quantile(sorted, 0.75),
    max: sorted[sorted.length - 1],
  };
}

// Run with --thresholds to see how every cut-off was worked out, which zips
// it leaves out, and what would change with other settings.
function printThresholdReport(table: ZipRow[], t: Thresholds) {
  const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
  const residential = table.filter((z) => z.units >= t.minUnits);
  const leftOut = table.filter((z) => z.units < t.minUnits);

  console.log("\n=== HOW THE CUT-OFFS WERE CALCULATED ===");
  console.log(
    `Settings: fence multiplier = ${THRESHOLD_SETTINGS.fenceMultiplier}, confidence z = ${THRESHOLD_SETTINGS.confidenceZ}`,
  );
  console.log(`Zip codes in the data: ${table.length}\n`);

  const homes = describe(table.map((z) => z.units).filter((v) => v > 0));
  console.log(`1) Minimum homes: ${fmt(t.minUnits)}`);
  console.log(
    `   Homes per zip: lowest ${fmt(homes.min)}, 25th pct ${fmt(homes.q1)}, median ${fmt(homes.median)}, 75th pct ${fmt(homes.q3)}, highest ${fmt(homes.max)}`,
  );
  console.log(
    `   Rated per 1,000 homes: ${residential.length} zips. Left out: ${leftOut.length}`,
  );
  if (leftOut.length > 0) {
    const shown = leftOut
      .slice(0, 40)
      .map((z) => `${z.zip} (${fmt(z.units)} homes)`)
      .join(", ");
    const more =
      leftOut.length > 40 ? ` ...and ${leftOut.length - 40} more` : "";
    console.log(`   Left out: ${shown}${more}`);
  }

  console.log("\n2) and 3) Minimum records, per source:");
  console.table(
    SOURCE_KEYS.map((key) => {
      const recent = describe(residential.map((z) => z[key].cur));
      return {
        source: sourceLabel(key),
        "recent: lowest": fmt(recent.min),
        "recent: median": fmt(recent.median),
        "MIN RECENT": t.minRecent[key],
        "zips kept": residential.filter((z) => z[key].cur >= t.minRecent[key])
          .length,
        "typical yearly change": `${(Math.expm1(t.typicalChange[key]) * 100).toFixed(0)}%`,
        "MIN PREVIOUS": t.minPrevious[key],
        "cap used": t.minPreviousCapped[key] ? "yes" : "no",
        "zips kept (improved)": table.filter(
          (z) => z[key].prev >= t.minPrevious[key],
        ).length,
      };
    }),
  );

  console.log("What if the fence multiplier were different? (affects 1 and 2)");
  console.table(
    [1, 1.5, 3].map((k) => {
      const alt = deriveThresholds(table, {
        ...THRESHOLD_SETTINGS,
        fenceMultiplier: k,
      });
      return {
        "fence multiplier": k,
        "min homes": alt.minUnits,
        "zips rated per 1,000 homes": table.filter(
          (z) => z.units >= alt.minUnits,
        ).length,
        "min recent (HPD / DOB / 311)": SOURCE_KEYS.map(
          (s) => alt.minRecent[s],
        ).join(" / "),
      };
    }),
  );

  console.log("What if the confidence level were different? (affects 3)");
  console.table(
    [
      { label: "90%", z: 1.645 },
      { label: "95%", z: 1.96 },
      { label: "99%", z: 2.576 },
    ].map(({ label, z }) => {
      const alt = deriveThresholds(table, {
        ...THRESHOLD_SETTINGS,
        confidenceZ: z,
      });
      return {
        confidence: `${label} (z = ${z})`,
        "min previous (HPD / DOB / 311)": SOURCE_KEYS.map(
          (s) => alt.minPrevious[s],
        ).join(" / "),
        "zips kept (HPD / DOB / 311)": SOURCE_KEYS.map(
          (s) => table.filter((x) => x[s].prev >= alt.minPrevious[s]).length,
        ).join(" / "),
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Building the leaderboards
// ---------------------------------------------------------------------------

type NameFor = (zip: string) => string;

function toRows(candidates: Candidate[], nameFor: NameFor): LeaderboardRow[] {
  return candidates.slice(0, TOP_N).map((c, i) => ({
    rank: i + 1,
    zip: c.zip,
    name: nameFor(c.zip),
    value: c.value,
    ...(c.detail ? { detail: c.detail } : {}),
    trend: c.trend,
    ...(c.breakdown ? { breakdown: c.breakdown } : {}),
  }));
}

const byZip = (a: { zip: string }, b: { zip: string }) =>
  a.zip.localeCompare(b.zip);

// Sorts items two ways (lowest first, highest first) and returns the top rows.
function fewestAndMost<
  T extends { zip: string; sortValue: number; candidate: Candidate },
>(items: T[], nameFor: NameFor): MetricBoards {
  const fewest = [...items].sort(
    (a, b) => a.sortValue - b.sortValue || byZip(a, b),
  );
  const most = [...items].sort(
    (a, b) => b.sortValue - a.sortValue || byZip(a, b),
  );
  return {
    fewest: toRows(
      fewest.map((i) => i.candidate),
      nameFor,
    ),
    most: toRows(
      most.map((i) => i.candidate),
      nameFor,
    ),
  };
}

// One source (HPD, DOB or 311), ranked either by rate or by total count.
// The big number is what the list is ranked by. The small line under it
// shows the other measure.
function sourceMetric(
  eligible: ZipRow[],
  key: SourceKey,
  mode: Mode,
  minUnits: number,
  nameFor: NameFor,
): MetricBoards {
  const unit = UNITS[key];
  const items = eligible.map((z) => {
    const open = z[key].open;
    const rate = ratePer1000(open, z.units);
    const rateText = z.units >= minUnits ? formatRate(rate) : undefined;
    const countText = formatCount(open, unit);
    return {
      zip: z.zip,
      sortValue: mode === "rate" ? rate : open,
      candidate: {
        zip: z.zip,
        value: mode === "rate" ? (rateText ?? countText) : countText,
        detail: mode === "rate" ? countText : rateText,
        trend: trendFrom(pctChange(z[key])),
      } as Candidate,
    };
  });
  return fewestAndMost(items, nameFor);
}

function sourceBoards(
  table: ZipRow[],
  key: SourceKey,
  t: Thresholds,
  nameFor: NameFor,
): BoardDoc {
  const countEligible = table.filter((z) => z[key].cur >= t.minRecent[key]);
  const rateEligible = countEligible.filter((z) => z.units >= t.minUnits);

  const improved = table
    .filter((z) => z[key].prev >= t.minPrevious[key])
    .map((z) => ({ zip: z.zip, pct: pctChange(z[key]) as number }))
    .filter((x) => x.pct <= -0.01)
    .sort((a, b) => a.pct - b.pct || byZip(a, b))
    .map(
      (x): Candidate => ({
        zip: x.zip,
        value: formatPct(x.pct),
        trend: "down",
      }),
    );

  return {
    rate: sourceMetric(rateEligible, key, "rate", t.minUnits, nameFor),
    count: sourceMetric(countEligible, key, "count", t.minUnits, nameFor),
    improved: toRows(improved, nameFor),
    zipCount: rateEligible.length,
  };
}

// Gives each zip one score from its position in all three sources, so one
// source with big numbers (311) can't take over. Low score = cleaner.
function scoreZips(
  eligible: ZipRow[],
  valueOf: (z: ZipRow, key: SourceKey) => number,
): Map<string, number> {
  const positions = {} as Record<SourceKey, Map<string, number>>;
  for (const key of SOURCE_KEYS) {
    positions[key] = percentileRanks(
      eligible.map((z): [string, number] => [z.zip, valueOf(z, key)]),
    );
  }
  const scores = new Map<string, number>();
  for (const z of eligible) {
    const sum = SOURCE_KEYS.reduce(
      (total, key) => total + (positions[key].get(z.zip) ?? 0),
      0,
    );
    scores.set(z.zip, sum / SOURCE_KEYS.length);
  }
  return scores;
}

function overallMetric(
  eligible: ZipRow[],
  mode: Mode,
  minUnits: number,
  nameFor: NameFor,
): MetricBoards {
  const scores = scoreZips(eligible, (z, key) =>
    mode === "rate" ? ratePer1000(z[key].open, z.units) : z[key].open,
  );

  const items = eligible.map((z) => {
    const total = z.hpd.open + z.dob.open + z.c311.open;
    const totalText = `${total.toLocaleString("en-US")} open`;
    const rateText =
      z.units >= minUnits ? formatRate(ratePer1000(total, z.units)) : undefined;
    return {
      zip: z.zip,
      sortValue: scores.get(z.zip) ?? 0,
      candidate: {
        zip: z.zip,
        value: mode === "rate" ? (rateText ?? totalText) : totalText,
        detail: mode === "rate" ? totalText : rateText,
        trend: trendFrom(meanOf(SOURCE_KEYS.map((k) => pctChange(z[k])))),
        breakdown: { hpd: z.hpd.open, dob: z.dob.open, c311: z.c311.open },
      } as Candidate,
    };
  });
  return fewestAndMost(items, nameFor);
}

function overallBoards(
  table: ZipRow[],
  t: Thresholds,
  nameFor: NameFor,
): BoardDoc {
  const countEligible = table.filter((z) =>
    SOURCE_KEYS.every((k) => z[k].cur >= t.minRecent[k]),
  );
  const rateEligible = countEligible.filter((z) => z.units >= t.minUnits);

  // For "Most improved" the colored bar shows last year's counts per source.
  const improved = table
    .filter((z) => SOURCE_KEYS.every((k) => z[k].prev >= t.minPrevious[k]))
    .map((z) => ({ z, pct: meanOf(SOURCE_KEYS.map((k) => pctChange(z[k]))) }))
    .filter(
      (x): x is { z: ZipRow; pct: number } => x.pct !== null && x.pct <= -0.01,
    )
    .sort((a, b) => a.pct - b.pct || byZip(a.z, b.z))
    .map(
      (x): Candidate => ({
        zip: x.z.zip,
        value: formatPct(x.pct),
        trend: "down",
        breakdown: { hpd: x.z.hpd.cur, dob: x.z.dob.cur, c311: x.z.c311.cur },
      }),
    );

  return {
    rate: overallMetric(rateEligible, "rate", t.minUnits, nameFor),
    count: overallMetric(countEligible, "count", t.minUnits, nameFor),
    improved: toRows(improved, nameFor),
    zipCount: rateEligible.length,
  };
}

// Optional file: { "10282": "Battery Park City", ... }
// Zips that are not in it fall back to their borough name.
function loadZipNames(): Record<string, string> {
  const file = path.join(process.cwd(), "scripts", "zip-names.json");
  if (!existsSync(file)) return {};
  return JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
}

function buildDocs(table: ZipRow[], t: Thresholds): Record<DocId, BoardDoc> {
  const names = loadZipNames();
  const boroughByZip = new Map(table.map((z) => [z.zip, z.borough]));
  const nameFor: NameFor = (zip) => {
    const borough = boroughByZip.get(zip);
    return names[zip] ?? (borough ? toTitle(borough) : "New York City");
  };

  return {
    overall: overallBoards(table, t, nameFor),
    hpd: sourceBoards(table, "hpd", t, nameFor),
    dob: sourceBoards(table, "dob", t, nameFor),
    "311": sourceBoards(table, "c311", t, nameFor),
  };
}

// ---------------------------------------------------------------------------
// Firestore
// ---------------------------------------------------------------------------

function getDb() {
  if (getApps().length === 0) {
    const json = process.env.FIREBASE_SERVICE_ACCOUNT;
    initializeApp({
      credential: json ? cert(JSON.parse(json)) : applicationDefault(),
    });
    getFirestore().settings({ ignoreUndefinedProperties: true });
  }
  return getFirestore();
}

const LABELS: Record<DocId, string> = {
  overall: "Overall",
  hpd: "HPD",
  dob: "DOB",
  "311": "311",
};

async function writeDocs(
  docs: Record<DocId, BoardDoc>,
  w: Windows,
  t: Thresholds,
) {
  const db = getDb();
  const batch = db.batch(); // all four documents are saved together, or not at all
  for (const id of Object.keys(docs) as DocId[]) {
    // batch.set replaces the whole document, so fields from older versions
    // of this script are removed automatically.
    batch.set(db.collection(COLLECTION).doc(id), {
      source: id,
      label: LABELS[id],
      ...docs[id],
      thresholds: thresholdsForDoc(t),
      windowStart: w.curStartIso.slice(0, 10),
      windowEnd: w.endIso.slice(0, 10),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
  await batch.commit();
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const dry = process.argv.includes("--dry");
  const w = makeWindows();
  log(
    `Windows: last year ${w.curStartIso.slice(0, 10)} to ${w.endIso.slice(0, 10)}, ` +
      `year before ${w.prevStartIso.slice(0, 10)} to ${w.curStartIso.slice(0, 10)}`,
  );

  const H = FIELDS.hpd;
  const D = FIELDS.dob;
  const C = FIELDS.c311;
  const P = FIELDS.pluto;
  await Promise.all([
    checkFields("HPD", DATASETS.hpd, [H.zip, H.borough, H.status, H.date]),
    checkFields("DOB", DATASETS.dob, [D.zip, D.status, D.date]),
    checkFields("311", DATASETS.c311, [C.zip, C.borough, C.closed, C.date]),
    checkFields("PLUTO", DATASETS.pluto, [P.zip, P.units]),
  ]);

  // One at a time. NYC Open Data slows down or times out when several big
  // queries run together, especially without an app token.
  const units = await fetchUnits();
  const hpd = await fetchHpd(w);
  const dob = await fetchDob(w);
  const c311 = await fetch311(w);

  const table = buildTable(hpd, dob, c311, units);
  log(`Joined table: ${table.length} zip codes`);

  const thresholds = deriveThresholds(table);
  log(
    `Cut-offs (calculated): min homes ${thresholds.minUnits.toLocaleString("en-US")}; ` +
      `min recent ${SOURCE_KEYS.map((k) => `${sourceLabel(k)} ${thresholds.minRecent[k]}`).join(", ")}; ` +
      `min previous ${SOURCE_KEYS.map((k) => `${sourceLabel(k)} ${thresholds.minPrevious[k]}`).join(", ")}`,
  );
  for (const key of SOURCE_KEYS) {
    if (thresholds.minPreviousCapped[key]) {
      log(
        `Note: the ${sourceLabel(key)} "min previous" cut-off was lowered by the safety cap so at least ${MIN_ZIPS_SANITY} zips stay on the board.`,
      );
    }
  }

  // Report only: show how the cut-offs were worked out, then stop.
  if (process.argv.includes("--thresholds")) {
    printThresholdReport(table, thresholds);
    log("Threshold report only: nothing written to Firestore.");
    return;
  }

  const docs = buildDocs(table, thresholds);
  for (const id of Object.keys(docs) as DocId[]) {
    const d = docs[id];
    log(`${LABELS[id]}: ${d.zipCount} ranked zips`);
    if (d.zipCount < MIN_ZIPS_SANITY) {
      throw new Error(
        `${LABELS[id]} only has ${d.zipCount} ranked zips (expected at least ${MIN_ZIPS_SANITY}). Nothing was written.`,
      );
    }
  }

  if (dry) {
    console.log(JSON.stringify(docs, null, 2));
    log("Dry run: nothing written to Firestore.");
    return;
  }

  await writeDocs(docs, w, thresholds);
  log(`Done. Wrote ${Object.keys(docs).length} documents to "${COLLECTION}".`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1); // a non-zero exit makes the scheduled run show as failed
});
