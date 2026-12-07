import { adminDb } from "@/auth/firebase/admin";

const NYC_OPEN_DATA = "https://data.cityofnewyork.us/resource";
const HPD_DATASET = "wvxf-dwi5"; // HPD housing violations
const DATASET_311 = "erm2-nwe9"; // 311 Service Requests
const DOB_DATASET = "eabe-havv"; // DOB complaints received

type Row = Record<string, unknown>;

export type BreakdownItem = { label: string; value: number };
export type MonthlyPoint = { month: string; current: number; previous: number };
export type SlowIssue = { label: string; medianDays: number; sampleSize: number };
export type BuildingItem = { address: string; bin: string; total: number; openCount: number };
export type RecentItem = { id: string; date: string; title: string; address: string; status: string };

export type AgencyStats = {
  total: number;
  open: number;
  previousTotal: number;
  yearOverYearChange: number | null;
  breakdown: BreakdownItem[]; // most common issue types
  monthly: MonthlyPoint[];
  medianClosureDays: number | null;
  closureSampleSize: number;
  closeSpeed: BreakdownItem[]; // histogram of days to close
  slowestIssues: SlowIssue[];
  streets: BreakdownItem[]; // streets with the most records
  worstBuildings: BuildingItem[];
  recent: RecentItem[];
  error?: string;
};

/** The three data sources, one dashboard tab each. */
export const AGENCIES = ["hpd", "311", "dob"] as const;
export type Agency = (typeof AGENCIES)[number];
export const isAgency = (value: unknown): value is Agency => AGENCIES.includes(value as Agency);

/** Everything one tab needs: the default numbers plus one result per filter combination, keyed "scope|type" (scope: all | open | closed). */
export type AgencyResult = { stats: AgencyStats; variants: Record<string, AgencyStats> };

/**
 * What the page receives. Only the first tab (HPD) is filled in up front;
 * the other tabs are fetched when opened, through /api/area?zip=...&agency=...
 */
export type AreaStats = {
  zip: string;
  borough: string;
  months: string[];
  results: Partial<Record<Agency, AgencyResult>>;
};

/** One record from any of the three sources, in a shared shape. */
type PreparedRow = {
  id: string;
  date: string;
  type: string;
  address: string;
  street: string;
  bin: string; // "" when the source has no BIN (311 has none)
  status: string;
  closedDate: string | null;
};

const CLOSE_BUCKETS = [
  { label: "≤1 mo", min: -1, max: 30 },
  { label: "1–3 mo", min: 30, max: 90 },
  { label: "3–6 mo", min: 90, max: 180 },
  { label: "6–12 mo", min: 180, max: 365 },
  { label: "1–2 yr", min: 365, max: 730 },
  { label: "2+ yr", min: 730, max: Infinity },
];

/* ---------- small helpers ---------- */

const str = (value: unknown): string => (value == null ? "" : String(value).trim());

/** Accepts ISO dates and US dates like "03/15/2025". */
function parseDate(value: unknown): Date | null {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

const titleCase = (text: string) => text.toLowerCase().replace(/(^|[\s/-])([a-z])/g, (_, sep, ch) => sep + ch.toUpperCase());

/** "HEATING" -> "Heating"; "Noise - Residential" is left as-is (already mixed case). */
const normalizeLabel = (text: unknown) => {
  const value = str(text);
  if (!value) return "Unspecified";
  return value === value.toUpperCase() ? titleCase(value) : value;
};

const normalizeAddress = (...parts: unknown[]) =>
  parts.map(str).filter(Boolean).join(" ").replace(/\s+/g, " ").toUpperCase();

/** 311's incident_address has no separate street field, so guess one by dropping a leading house number. */
const streetFromAddress = (address: string) => titleCase(address.replace(/^\d+[\w-]*\s*/, ""));

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function daysBetween(start: string, end: string): number | null {
  const a = parseDate(start);
  const b = parseDate(end);
  if (!a || !b || b < a) return null;
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

const isClosed = (status: string) => /(clos|resolved|dismissed|completed|withdrawn|corrected|abated)/i.test(status);

/** Counts how often each non-empty value appears. Returns the top `limit`, biggest first. */
function countTop(values: string[], limit: number): BreakdownItem[] {
  const counts = new Map<string, number>();
  values.forEach((v) => v && counts.set(v, (counts.get(v) ?? 0) + 1));
  return [...counts].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, limit);
}

/** The 12 latest complete months, and the same 12 months a year earlier. */
function monthPeriods() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const current = Array.from({ length: 12 }, (_, i) => {
    const date = new Date(start.getFullYear(), start.getMonth() - 12 + i, 1);
    return { key: monthKey(date), label: date.toLocaleString("en-US", { month: "short" }) };
  });
  const previous = current.map((item) => {
    const [year, month] = item.key.split("-").map(Number);
    return { key: monthKey(new Date(year, month - 13, 1)), label: item.label };
  });
  return { current, previous };
}

/* ---------- issue types ---------- */

/** Keyword grouping of HPD violation text. Not an official agency classification. */
function hpdType(description: unknown): string {
  const s = str(description).toLowerCase();
  if (/heat|hot water/.test(s)) return "Heat / hot water";
  if (/mice|rat|rodent|roach|cockroach|pest|vermin|bedbug/.test(s)) return "Pests / rodents";
  if (/mold|mould|mildew/.test(s)) return "Mold / mildew";
  if (/leak|water damage|water infiltration|water penetration/.test(s)) return "Leaks / water damage";
  if (/elevator|lift\b/.test(s)) return "Elevator";
  if (/plumb|toilet|sink|drain|sewer/.test(s)) return "Plumbing";
  if (/electric|wiring|outlet|light fixture/.test(s)) return "Electrical";
  if (/window|door|lock/.test(s)) return "Doors / windows";
  if (/fire escape|smoke detector|carbon monoxide|fire safety/.test(s)) return "Fire safety";
  if (/lead paint|lead-based paint/.test(s)) return "Lead paint";
  if (/rubbish|garbage|trash|sanitation|waste/.test(s)) return "Sanitation";
  if (/roof|ceiling|wall|floor|structural|foundation/.test(s)) return "Structural / surfaces";
  if (/ventilat|air condition/.test(s)) return "Ventilation / cooling";
  return "Other / unclassified";
}

/**
 * DOB complaint category codes grouped into readable themes.
 * Codes come from the official DOB list (nyc.gov/assets/buildings/pdf/complaint_category.pdf).
 */
const DOB_GROUPS: Record<string, string> = {
  "Illegal conversion & use": "1A 45 71 72 74 48 33 92 4A 51 5H 7B 31 32 75 27 4G",
  "Work without permit": "5 11 83 86 5G 90 96 6X 7J 46 47 2A",
  "Construction site safety": "1 2 3 4 4X 6 7 8 9 10 12 14 15 16 17 18 19 21 22 23 24 25 26 42 67 68 69 70 88 89 91 1E 1F 1G 2C 2D",
  "Structural & façade": "28 29 30 40 41 43 54 84 2K 2L 2F 5C 87 93 2P",
  Elevators: "13 62 63 64 80 81 6M 6S 3D",
  Boilers: "56 57 58 82",
  "Electrical, plumbing & gas": "59 60 61 65 66 76 94 85 53 3A 1V 1W",
  "Fire safety & egress": "37 38 39 44 52",
  "Failure to maintain": "73 6V 6W",
  "Signs, zoning & other uses": "2G 49 50 55 34 35 36 20 77 78 79 3G",
};
const DOB_GROUP_BY_CODE = new Map(
  Object.entries(DOB_GROUPS).flatMap(([label, codes]) => codes.split(" ").map((code) => [code, label] as const)),
);

function dobType(value: unknown): string {
  const raw = str(value);
  if (!raw) return "Unspecified";
  const code = raw.toUpperCase().replace(/^0+(?=.)/, ""); // "05" -> "5"
  if (code.length > 2) return titleCase(raw); // dataset already holds a description
  return DOB_GROUP_BY_CODE.get(code) ?? "Other / administrative";
}

/* ---------- fetching ---------- */

/** An error that retrying will not fix (bad query, unexpected response). */
class FatalFetchError extends Error {}

const RETRY_DELAYS_MS = [1500, 4000]; // wait before the 2nd and 3rd attempt
const FETCH_TIMEOUT_MS = 40_000; // big zips return tens of thousands of rows, which NYC can take 20-30s to send
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * NYC Open Data often answers 503/429 when it is busy or when too many anonymous requests come from one IP.
 * So 429 and 5xx responses are retried with a short wait. A free app token (set SOCRATA_APP_TOKEN in
 * .env.local) gives much higher limits and removes most of these errors. Timeouts are not retried, to stay inside maxDuration.
 */
async function fetchNYC(dataset: string, params: Record<string, string>): Promise<Row[]> {
  const url = new URL(`${NYC_OPEN_DATA}/${dataset}.json`);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));

  const token = process.env.SOCRATA_APP_TOKEN ?? process.env.NYC_OPEN_DATA_APP_TOKEN; // same variable name the rest of the project uses
  const headers: Record<string, string> = token ? { "X-App-Token": token } : {};

  let lastError: unknown = new Error(`${dataset} request failed`);
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    if (attempt > 0) await sleep(RETRY_DELAYS_MS[attempt - 1]);
    try {
      // Responses are several MB, over the 2 MB limit of the Next.js fetch cache. Firestore is our cache instead.
      const response = await fetch(url.toString(), { cache: "no-store", headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!response.ok) {
        const error = new Error(`${dataset} request failed: ${response.status}`);
        if (response.status === 429 || response.status >= 500) { lastError = error; continue; }
        throw new FatalFetchError(error.message);
      }

      const data: unknown = await response.json();
      if (!Array.isArray(data)) throw new FatalFetchError("Unexpected NYC Open Data response.");
      return data as Row[];
    } catch (error) {
      if (error instanceof FatalFetchError || (error instanceof Error && error.name === "TimeoutError")) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

const twoYearsAgoIso = () => {
  const start = new Date();
  start.setMonth(start.getMonth() - 24);
  return start.toISOString().slice(0, 10);
};

/** HPD violations for a zip, last 24 months. This is also where we learn which BINs (buildings) sit in the zip. */
async function fetchHpdRows(zip: string): Promise<PreparedRow[]> {
  const rows = await fetchNYC(HPD_DATASET, {
    $where: `zip='${zip}' AND inspectiondate >= '${twoYearsAgoIso()}T00:00:00'`,
    $select: "violationid,bin,housenumber,lowhousenumber,streetname,novdescription,inspectiondate,violationstatus,currentstatus,currentstatusdate",
    $order: "inspectiondate DESC",
    $limit: "50000",
  });

  return rows.map((row) => {
    const status = str(row.currentstatus) || str(row.violationstatus);
    return {
      id: str(row.violationid),
      date: str(row.inspectiondate),
      type: hpdType(row.novdescription),
      address: normalizeAddress(row.housenumber ?? row.lowhousenumber, row.streetname),
      street: titleCase(str(row.streetname)),
      bin: str(row.bin),
      status,
      // The date the status last changed. It is a proxy for the close date, not proof of repair.
      closedDate: isClosed(status) && str(row.currentstatusdate) ? str(row.currentstatusdate) : null,
    };
  });
}


/**
 * Which 311 agencies to load. [] = every 311 request (all metrics, all complaint types).
 * To load less, list agencies, e.g. ["HPD"] for housing complaints only.
 */
const AGENCIES_311: string[] = [];
/**
 * Cap on 311 rows, to keep the download fast. Newest rows come first, so in a very busy zip the OLDEST months get
 * cut off, which makes the 12-month total and the change vs. previous year too low. The terminal prints a warning
 * when the cap is hit. Raise it for more accuracy, lower it for more speed.
 */
const LIMIT_311 = 15000;

/** 311 service requests for a zip, last 24 months, via the dataset's `incident_zip` field. */
async function fetch311Rows(zip: string): Promise<PreparedRow[]> {
  const agencyFilter = AGENCIES_311.length ? ` AND agency in(${AGENCIES_311.map((a) => `'${a}'`).join(",")})` : "";
  const rows = await fetchNYC(DATASET_311, {
    $select: "unique_key,created_date,closed_date,complaint_type,incident_address,status",
    $where: `incident_zip='${zip}' AND created_date >= '${twoYearsAgoIso()}T00:00:00'${agencyFilter}`,
    $order: "created_date DESC",
    $limit: String(LIMIT_311),
  });
  if (rows.length >= LIMIT_311) console.warn(`311 ${zip}: hit the ${LIMIT_311}-row cap, the oldest months are missing`);

  return rows.map((row) => {
    const address = normalizeAddress(row.incident_address);
    return {
      id: str(row.unique_key),
      date: str(row.created_date),
      type: normalizeLabel(row.complaint_type),
      address,
      street: streetFromAddress(address),
      bin: "", // 311 has no BIN; these rows never link to a building page
      status: str(row.status) || "Unknown",
      closedDate: str(row.closed_date) || null,
    };
  });
}

/**
 * DOB complaints for a zip, last 24 months.
 * This dataset can store dates as text ("03/15/2025"), where a normal date filter matches nothing.
 * So we try the date filter first, then fall back to matching on the year.
 * Unlike the old version, a failed request is NOT swallowed into "0 complaints": if every attempt
 * errors we throw, so the tab shows a retry message instead of silently looking empty.
 */
async function fetchDobRows(zip: string): Promise<PreparedRow[]> {
  const select = "complaint_number,status,date_entered,complaint_category,disposition_date,disposition_code,house_number,house_street,zip_code,bin";
  const year = new Date().getFullYear();

  // Same check the leaderboard script uses: look at one real date to see whether the column is text ("03/15/2025")
  // or a real timestamp, because the two need different filters. Defaults to text if the check itself fails.
  let isText = true;
  try {
    const sample = await fetchNYC(DOB_DATASET, { $select: "date_entered", $where: "date_entered IS NOT NULL", $limit: "1" });
    if (sample.length) isText = /^\d{2}\/\d{2}\/\d{4}/.test(str(sample[0].date_entered));
    console.log(`DOB date column looks like ${isText ? "text (MM/DD/YYYY)" : "a timestamp"}`);
  } catch (error) {
    console.error("DOB date check failed:", error);
  }

  const dateFilter = isText
    ? [year, year - 1, year - 2].map((y) => `date_entered like '%/${y}'`).join(" OR ")
    : `date_entered >= '${twoYearsAgoIso()}T00:00:00'`;

  // Tried in order, the first one that returns rows wins. The second covers zips stored with extra
  // characters ("10075-1234"), in case the exact match finds nothing.
  const filters = [`zip_code='${zip}' AND (${dateFilter})`, `zip_code like '${zip}%' AND (${dateFilter})`];

  let rows: Row[] = [];
  let lastError: unknown = null;
  let anySucceeded = false;
  for (const where of filters) {
    try {
      rows = await fetchNYC(DOB_DATASET, { $where: where, $select: select, $limit: "50000" });
      anySucceeded = true;
      console.log(`DOB ${zip}: ${rows.length} rows for filter: ${where.slice(0, 90)}`); // shows in the terminal, helps debug empty results
      if (rows.length) break;
    } catch (error) {
      lastError = error;
      console.error("DOB query failed:", error);
    }
  }
  // Only a real failure throws. If at least one query worked and found nothing, the zip simply has no records.
  if (!rows.length && !anySucceeded && lastError) throw lastError;

  // Nothing found. Log a few raw records so we can see how this dataset really stores zips and dates.
  if (!rows.length) {
    for (const where of [`zip_code like '%${zip}%'`, `date_entered like '%${year}%'`, ""]) {
      try {
        const sample = await fetchNYC(DOB_DATASET, { ...(where ? { $where: where } : {}), $select: select, $limit: "3" });
        console.log(`DOB probe (${where || "no filter"}):`, JSON.stringify(sample));
      } catch (error) {
        console.error("DOB probe failed:", error);
      }
    }
  }

  // The year filter can include months older than 24 months, so cut those off here.
  const cutoff = new Date(`${twoYearsAgoIso()}T00:00:00`);
  rows = rows.filter((row) => {
    const entered = parseDate(row.date_entered);
    return !entered || entered >= cutoff;
  });

  return rows.map((row) => {
    const status = str(row.status);
    const dispositionDate = str(row.disposition_date);
    return {
      id: str(row.complaint_number),
      date: str(row.date_entered),
      type: dobType(row.complaint_category),
      address: normalizeAddress(row.house_number, row.house_street),
      street: titleCase(str(row.house_street)),
      bin: str(row.bin),
      status: status || (dispositionDate ? "Disposition recorded" : "Unknown"),
      closedDate: dispositionDate || null,
    };
  });
}

const ROW_FETCHERS: Record<Agency, (zip: string) => Promise<PreparedRow[]>> = {
  hpd: fetchHpdRows,
  "311": fetch311Rows,
  dob: fetchDobRows,
};
const AGENCY_NAME: Record<Agency, string> = { hpd: "HPD", "311": "311", dob: "DOB" };

/* ---------- statistics ---------- */

/** Turns prepared rows into everything the dashboard shows. */
function summarize(rows: PreparedRow[], typeSource: PreparedRow[] = rows): AgencyStats {
  const periods = monthPeriods();
  const currentStart = periods.current[0].key;
  const currentEnd = monthKey(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const previousStart = periods.previous[0].key;

  const inWindow = (row: PreparedRow, start: string, end: string) => {
    const date = parseDate(row.date);
    if (!date) return false;
    const key = monthKey(date);
    return key >= start && key < end;
  };

  const currentRows = rows.filter((r) => inWindow(r, currentStart, currentEnd));
  const previousRows = rows.filter((r) => inWindow(r, previousStart, currentStart));

  const countMonths = (source: PreparedRow[]) => {
    const counts = new Map<string, number>();
    source.forEach((row) => {
      const date = parseDate(row.date);
      if (date) counts.set(monthKey(date), (counts.get(monthKey(date)) ?? 0) + 1);
    });
    return counts;
  };
  const currentCounts = countMonths(currentRows);
  const previousCounts = countMonths(previousRows);

  const monthly = periods.current.map((period, i) => ({
    month: period.label,
    current: currentCounts.get(period.key) ?? 0,
    previous: previousCounts.get(periods.previous[i].key) ?? 0,
  }));

  // How long records took to close (needs a valid recorded end date).
  const closures = rows
    .map((row) => ({ type: row.type, days: row.closedDate ? daysBetween(row.date, row.closedDate) : null }))
    .filter((item): item is { type: string; days: number } => item.days !== null && item.days <= 3650);

  const closeSpeed = CLOSE_BUCKETS.map((b) => ({
    label: b.label,
    value: closures.filter((c) => c.days > b.min && c.days <= b.max).length,
  }));

  const daysByType = new Map<string, number[]>();
  closures.forEach(({ type, days }) => daysByType.set(type, [...(daysByType.get(type) ?? []), days]));

  const slowestIssues = [...daysByType]
    .map(([label, values]) => ({ label, medianDays: Math.round(median(values) ?? 0), sampleSize: values.length }))
    .filter((item) => item.sampleSize >= 3)
    .sort((a, b) => b.medianDays - a.medianDays)
    .slice(0, 7);

  // Buildings (or, for 311, addresses) with the most open records.
  const buildings = new Map<string, BuildingItem>();
  rows.forEach((row) => {
    if (!row.address) return;
    const item = buildings.get(row.address) ?? { address: row.address, bin: row.bin, total: 0, openCount: 0 };
    item.total += 1;
    if (!isClosed(row.status)) item.openCount += 1;
    if (!item.bin) item.bin = row.bin;
    buildings.set(row.address, item);
  });
  const worstBuildings = [...buildings.values()]
    .sort((a, b) => b.openCount - a.openCount || b.total - a.total)
    .slice(0, 6);

  const recent = [...currentRows]
    .sort((a, b) => (parseDate(b.date)?.getTime() ?? 0) - (parseDate(a.date)?.getTime() ?? 0))
    .slice(0, 8)
    .map((row) => ({
      id: row.id,
      date: row.date,
      title: row.type,
      address: row.address || "Address unavailable",
      status: row.status || "Unknown",
    }));

  const previousTotal = previousRows.length;

  return {
    total: currentRows.length,
    open: rows.filter((row) => !isClosed(row.status)).length,
    previousTotal,
    yearOverYearChange: previousTotal === 0 ? null : ((currentRows.length - previousTotal) / previousTotal) * 100,
    breakdown: countTop(typeSource.filter((r) => inWindow(r, currentStart, currentEnd)).map((r) => r.type), 8),
    monthly,
    medianClosureDays: median(closures.map((item) => item.days)),
    closureSampleSize: closures.length,
    closeSpeed,
    slowestIssues,
    streets: countTop(currentRows.map((r) => r.street), 6),
    worstBuildings,
    recent,
  };
}

const SCOPES = ["all", "open", "closed"] as const;

/**
 * Computes the default stats plus one result per filter combination, so the page can filter instantly.
 * In: prepared rows. Out: { stats, variants } where variants are keyed "scope|type".
 */
function buildAgency(rows: PreparedRow[]): AgencyResult {
  const types = countTop(rows.map((r) => r.type), 10).map((t) => t.label);
  const variants: Record<string, AgencyStats> = {};

  for (const scope of SCOPES) {
    const scopeRows = scope === "all" ? rows : rows.filter((r) => isClosed(r.status) === (scope === "closed"));
    for (const type of [null, ...types]) {
      if (scope === "all" && type === null) continue; // that one is `stats`
      const subset = type ? scopeRows.filter((r) => r.type === type) : scopeRows;
      variants[`${scope}|${type ?? "all"}`] = summarize(subset, scopeRows);
    }
  }
  return { stats: summarize(rows), variants };
}

function emptyStats(error: string): AgencyStats {
  return {
    total: 0, open: 0, previousTotal: 0, yearOverYearChange: null,
    breakdown: [], monthly: [], medianClosureDays: null, closureSampleSize: 0,
    closeSpeed: [], slowestIssues: [], streets: [], worstBuildings: [], recent: [], error,
  };
}

function boroughFromZip(zip: string): string {
  const n = Number(zip);
  if (n >= 10001 && n <= 10282) return "Manhattan";
  if (n >= 10301 && n <= 10314) return "Staten Island";
  if (n >= 10451 && n <= 10475) return "Bronx";
  if (n >= 11201 && n <= 11256) return "Brooklyn";
  if (n >= 11004 && n <= 11697) return "Queens";
  return "";
}

/* ---------- Firestore cache (one document per zip AND agency, so a failing source never blocks the others) ---------- */

const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 1 day
const CACHE_VERSION = 6; // bump when the AgencyResult shape changes, so old cached documents are ignored
const cacheDoc = (zip: string, agency: Agency) => adminDb.collection("areaStats").doc(`${zip}_${agency}`);

/** Reads cached results. Out: the result, or null if missing, expired, an older shape, or unreadable. */
async function readCache(zip: string, agency: Agency): Promise<AgencyResult | null> {
  try {
    const snap = await cacheDoc(zip, agency).get();
    if (!snap.exists) return null;

    const { data, updatedAt, version } = snap.data() as { data: AgencyResult; updatedAt: number; version?: number };
    const isFresh = Date.now() - updatedAt < CACHE_MAX_AGE_MS;
    return isFresh && version === CACHE_VERSION ? data : null;
  } catch (error) {
    console.error("areaStats cache read failed:", error);
    return null;
  }
}

/** Saves results. Failures are only logged, because the cache is just a speed-up. */
async function writeCache(zip: string, agency: Agency, result: AgencyResult): Promise<void> {
  try {
    await cacheDoc(zip, agency).set({
      data: JSON.parse(JSON.stringify(result)), // drops undefined values, which Firestore rejects
      updatedAt: Date.now(),
      version: CACHE_VERSION,
    });
  } catch (error) {
    console.error("areaStats cache write failed:", error);
  }
}

/* ---------- public API ---------- */

/**
 * Results for ONE tab of one zip: from the cache when fresh, otherwise fetched, computed and cached.
 * A failed fetch comes back as a result with `stats.error` set (and is not cached), so the tab can offer a retry.
 */
export async function getAgencyResult(zip: string, agency: Agency): Promise<AgencyResult> {
  if (!/^\d{5}$/.test(zip)) throw new Error("Invalid ZIP code.");

  const cached = await readCache(zip, agency);
  if (cached) return cached;

  try {
    const result = buildAgency(await ROW_FETCHERS[agency](zip));
    await writeCache(zip, agency, result);
    return result;
  } catch (error) {
    console.error(`${agency} stats failed for ${zip}:`, error);
    return { stats: emptyStats(`${AGENCY_NAME[agency]} data could not be loaded. Please try again.`), variants: {} };
  }
}

/** What the page loads up front: only the first tab. The other tabs load when opened, through /api/area?agency=. */
export async function getAreaStats(zip: string, firstTab: Agency = "hpd"): Promise<AreaStats> {
  if (!/^\d{5}$/.test(zip)) throw new Error("Invalid ZIP code.");

  return {
    zip,
    borough: boroughFromZip(zip),
    months: monthPeriods().current.map((item) => item.label),
    results: { [firstTab]: await getAgencyResult(zip, firstTab) },
  };
}