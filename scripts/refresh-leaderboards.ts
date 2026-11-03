/**
 * Refreshes the Nest Watch zip-code leaderboards in Firestore.
 *
 * What it does:
 *   1. Pulls counts per zip code from NYC Open Data (HPD, DOB, 311).
 *   2. Builds the leaderboard lists (fewest, most, most improved) for
 *      Overall, HPD, DOB and 311.
 *   3. Writes one Firestore document per tab: leaderboards/{overall|hpd|dob|311}
 *
 * Run from the repo root:
 *   npx tsx scripts/refresh-leaderboards.ts          (fetch + write to Firestore)
 *   npx tsx scripts/refresh-leaderboards.ts --dry    (fetch + print, no write)
 *
 * Environment variables:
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
// Settings you may want to change
// ---------------------------------------------------------------------------

const SOCRATA_BASE = "https://data.cityofnewyork.us/resource";

const DATASETS = {
  hpd: "wvxf-dwi5", // HPD Housing Maintenance Code Violations
  dob: "eabe-havv", // DOB Complaints Received
  c311: "erm2-nwe9", // 311 Service Requests (2010 to present)
};

// Column names. If NYC renames a column, fix it here.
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
};

const COLLECTION = process.env.FIRESTORE_COLLECTION ?? "leaderboards";

// How many rows each leaderboard card shows.
const TOP_N = 5;

// "Year over year" = the last 365 days vs the 365 days before that.
const WINDOW_DAYS = 365;

// 311 has every kind of complaint (noise, trash, rats...). To only count
// housing and building complaints, use e.g. ["HPD", "DOB"]. null = all of 311.
const THREE11_AGENCIES: string[] | null = null;

type SourceKey = "hpd" | "dob" | "c311";

// A zip needs at least this many records in the last 365 days to be ranked.
// This keeps tiny or non-residential zips (airports, parks) off the boards.
const MIN_RECENT: Record<SourceKey, number> = { hpd: 25, dob: 10, c311: 25 };

// A zip needs at least this many records in the year before to be ranked on
// "Most improved". This stops "4 down to 2" from beating "400 down to 280".
const MIN_PREVIOUS: Record<SourceKey, number> = { hpd: 50, dob: 20, c311: 50 };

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
  trend?: Trend;
  breakdown?: Breakdown;
};

type Boards = {
  fewest: LeaderboardRow[];
  most: LeaderboardRow[];
  improved: LeaderboardRow[];
};

type BoardDoc = Boards & { zipCount: number };
type DocId = "overall" | "hpd" | "dob" | "311";

type Counts = { open: number; cur: number; prev: number };

type SourceResult = {
  counts: Map<string, Counts>;
  boroughVotes: Map<string, Map<string, number>>;
};

type ZipRow = {
  zip: string;
  borough?: string;
  hpd: Counts;
  dob: Counts;
  c311: Counts;
};

type Candidate = {
  zip: string;
  value: string;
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

// ---------------------------------------------------------------------------
// Small helpers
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

function meanOf(values: (number | null)[]): number | null {
  const real = values.filter((v): v is number => v !== null);
  if (real.length === 0) return null;
  return real.reduce((a, b) => a + b, 0) / real.length;
}

// Turns raw counts into a 0..1 position (0 = lowest count, 1 = highest).
// Equal counts share the same position.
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
        signal: AbortSignal.timeout(180_000),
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
    const rows = await soqlAll(dataset, {
      $select: `${zipField}, ${boroughField}, count(*) as n`,
      $where: where,
      $group: `${zipField}, ${boroughField}`,
      $order: `${zipField}, ${boroughField}`,
    });
    if (rows.length === 0) {
      throw new Error(
        `${label}: the "${field}" query returned no rows. Check FIELDS and the status values in this file.`,
      );
    }
    for (const row of rows) {
      const zip = normalizeZip(row[zipField]);
      if (zip) add(result, zip, field, Number(row.n), row[boroughField]);
    }
    log(`${label} ${field}: ${rows.length} groups`);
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

// ---------------------------------------------------------------------------
// Joining the three sources into one table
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
    hpd: hpd.counts.get(zip) ?? empty(),
    dob: dob.counts.get(zip) ?? empty(),
    c311: c311.counts.get(zip) ?? empty(),
  }));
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
    trend: c.trend,
    ...(c.breakdown ? { breakdown: c.breakdown } : {}),
  }));
}

const byZip = (a: { zip: string }, b: { zip: string }) =>
  a.zip.localeCompare(b.zip);

function sourceBoards(
  table: ZipRow[],
  key: SourceKey,
  nameFor: NameFor,
): BoardDoc {
  const unit = UNITS[key];
  const ranked = table.filter((z) => z[key].cur >= MIN_RECENT[key]);

  const toCandidate = (z: ZipRow): Candidate => ({
    zip: z.zip,
    value: formatCount(z[key].open, unit),
    trend: trendFrom(pctChange(z[key])),
  });

  const fewest = [...ranked]
    .sort((a, b) => a[key].open - b[key].open || byZip(a, b))
    .map(toCandidate);

  const most = [...ranked]
    .sort((a, b) => b[key].open - a[key].open || byZip(a, b))
    .map(toCandidate);

  const improved = table
    .filter((z) => z[key].prev >= MIN_PREVIOUS[key])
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
    fewest: toRows(fewest, nameFor),
    most: toRows(most, nameFor),
    improved: toRows(improved, nameFor),
    zipCount: ranked.length,
  };
}

// Overall: each zip gets a score from its position in all three sources
// (so 311's big numbers can't take over). Low score = cleaner.
function overallBoards(table: ZipRow[], nameFor: NameFor): BoardDoc {
  const keys: SourceKey[] = ["hpd", "dob", "c311"];

  const eligible = table.filter((z) =>
    keys.every((k) => z[k].cur >= MIN_RECENT[k]),
  );

  const positions = {} as Record<SourceKey, Map<string, number>>;
  for (const k of keys) {
    positions[k] = percentileRanks(
      eligible.map((z): [string, number] => [z.zip, z[k].open]),
    );
  }

  const scored = eligible.map((z) => {
    const score =
      keys.reduce((sum, k) => sum + (positions[k].get(z.zip) ?? 0), 0) / 3;
    const total = z.hpd.open + z.dob.open + z.c311.open;
    return {
      zip: z.zip,
      score,
      candidate: {
        zip: z.zip,
        value: `${total.toLocaleString("en-US")} open`,
        trend: trendFrom(meanOf(keys.map((k) => pctChange(z[k])))),
        breakdown: { hpd: z.hpd.open, dob: z.dob.open, c311: z.c311.open },
      } as Candidate,
    };
  });

  const fewest = [...scored]
    .sort((a, b) => a.score - b.score || byZip(a, b))
    .map((s) => s.candidate);
  const most = [...scored]
    .sort((a, b) => b.score - a.score || byZip(a, b))
    .map((s) => s.candidate);

  // For "Most improved" the colored bar shows last year's counts per source.
  const improved = table
    .filter((z) => keys.every((k) => z[k].prev >= MIN_PREVIOUS[k]))
    .map((z) => ({ z, pct: meanOf(keys.map((k) => pctChange(z[k]))) }))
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
    fewest: toRows(fewest, nameFor),
    most: toRows(most, nameFor),
    improved: toRows(improved, nameFor),
    zipCount: eligible.length,
  };
}

// maps zips to neighborhood name
// Zips that are not in it fall back to their borough name.
function loadZipNames(): Record<string, string> {
  const file = path.join(process.cwd(), "scripts", "zip-names.json");
  if (!existsSync(file)) return {};
  return JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
}

function buildDocs(table: ZipRow[]): Record<DocId, BoardDoc> {
  const names = loadZipNames();
  const boroughByZip = new Map(table.map((z) => [z.zip, z.borough]));
  const nameFor: NameFor = (zip) => {
    const borough = boroughByZip.get(zip);
    return names[zip] ?? (borough ? toTitle(borough) : "New York City");
  };

  return {
    overall: overallBoards(table, nameFor),
    hpd: sourceBoards(table, "hpd", nameFor),
    dob: sourceBoards(table, "dob", nameFor),
    "311": sourceBoards(table, "c311", nameFor),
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

async function writeDocs(docs: Record<DocId, BoardDoc>, w: Windows) {
  const db = getDb();
  const batch = db.batch(); // all four documents are saved together, or not at all
  for (const id of Object.keys(docs) as DocId[]) {
    batch.set(db.collection(COLLECTION).doc(id), {
      source: id,
      label: LABELS[id],
      ...docs[id],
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
  await Promise.all([
    checkFields("HPD", DATASETS.hpd, [H.zip, H.borough, H.status, H.date]),
    checkFields("DOB", DATASETS.dob, [D.zip, D.status, D.date]),
    checkFields("311", DATASETS.c311, [C.zip, C.borough, C.closed, C.date]),
  ]);

  const [hpd, dob, c311] = await Promise.all([
    fetchHpd(w),
    fetchDob(w),
    fetch311(w),
  ]);

  const table = buildTable(hpd, dob, c311);
  log(`Joined table: ${table.length} zip codes`);

  const docs = buildDocs(table);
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

  await writeDocs(docs, w);
  log(`Done. Wrote ${Object.keys(docs).length} documents to "${COLLECTION}".`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1); // a non-zero exit makes the scheduled run show as failed
});
