import { adminDb } from "@/auth/firebase/admin";

const NYC_OPEN_DATA = "https://data.cityofnewyork.us/resource";
const HPD_DATASET = "wvxf-dwi5"; // HPD housing violations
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

export type AreaStats = {
  zip: string;
  borough: string;
  months: string[];
  hpd: AgencyStats;
  dob: AgencyStats;
  /** Results for every filter combination, keyed "scope|type" (scope: all | open | closed, type: issue type or "all"). */
  variants: { hpd: Record<string, AgencyStats>; dob: Record<string, AgencyStats> };
};

type AgencyResult = { stats: AgencyStats; variants: Record<string, AgencyStats> };

/** One record from either dataset, in a shared shape. */
type PreparedRow = {
  id: string;
  date: string;
  type: string;
  address: string;
  street: string;
  bin: string;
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

const normalizeAddress = (...parts: unknown[]) =>
  parts.map(str).filter(Boolean).join(" ").replace(/\s+/g, " ").toUpperCase();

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

async function fetchNYC(dataset: string, params: Record<string, string>): Promise<Row[]> {
  const url = new URL(`${NYC_OPEN_DATA}/${dataset}.json`);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));

  // Responses are several MB, over the 2 MB limit of the Next.js fetch cache. Firestore is our cache instead.
  const response = await fetch(url.toString(), { cache: "no-store" });
  if (!response.ok) throw new Error(`NYC Open Data request failed: ${response.status}`);

  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new Error("Unexpected NYC Open Data response.");
  return data as Row[];
}

const twoYearsAgoIso = () => {
  const start = new Date();
  start.setMonth(start.getMonth() - 24);
  return start.toISOString().slice(0, 10);
};

/** HPD violations for a zip, last 24 months. */
async function getHPD(zip: string): Promise<AgencyResult> {
  const rows = await fetchNYC(HPD_DATASET, {
    $where: `zip='${zip}' AND inspectiondate >= '${twoYearsAgoIso()}T00:00:00'`,
    $select: "violationid,bin,housenumber,lowhousenumber,streetname,novdescription,inspectiondate,violationstatus,currentstatus,currentstatusdate",
    $order: "inspectiondate DESC",
    $limit: "50000",
  });

  return buildAgency(
    rows.map((row) => {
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
    }),
  );
}

/**
 * DOB complaints for a zip, last 24 months.
 * This dataset can store dates as text ("03/15/2025"), where a normal date filter matches nothing.
 * So we try the date filter first, then fall back to matching on the year.
 */
async function fetchDobRows(zip: string): Promise<Row[]> {
  const select = "complaint_number,status,date_entered,complaint_category,disposition_date,disposition_code,house_number,house_street,zip_code,bin";
  const year = new Date().getFullYear();
  const yearMatch = [year, year - 1, year - 2].map((y) => `date_entered like '%${y}%'`).join(" OR ");

  const filters = [
    `zip_code='${zip}' AND date_entered >= '${twoYearsAgoIso()}T00:00:00'`,
    `zip_code='${zip}' AND (${yearMatch})`,
  ];

  for (const where of filters) {
    try {
      const rows = await fetchNYC(DOB_DATASET, { $where: where, $select: select, $limit: "50000" });
      if (rows.length) return rows;
    } catch {
      // try the next filter
    }
  }
  return [];
}

async function getDOB(zip: string): Promise<AgencyResult> {
  const rows = await fetchDobRows(zip);

  return buildAgency(
    rows.map((row) => {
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
    }),
  );
}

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

  // Buildings with the most open records.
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

/** Fetches NYC Open Data and builds the stats. This is the slow part, so getAreaStats caches it. */
async function computeAreaStats(zip: string): Promise<AreaStats> {
  if (!/^\d{5}$/.test(zip)) throw new Error("Invalid ZIP code.");

  const [hpdResult, dobResult] = await Promise.allSettled([getHPD(zip), getDOB(zip)]);
  const unavailable = (message: string): AgencyResult => ({ stats: emptyStats(message), variants: {} });

  const hpd = hpdResult.status === "fulfilled" ? hpdResult.value : unavailable("HPD data could not be loaded.");
  const dob = dobResult.status === "fulfilled" ? dobResult.value : unavailable("DOB data could not be loaded.");

  return {
    zip,
    borough: boroughFromZip(zip),
    months: monthPeriods().current.map((item) => item.label),
    hpd: hpd.stats,
    dob: dob.stats,
    variants: { hpd: hpd.variants, dob: dob.variants },
  };
}

/* ---------- Firestore cache ---------- */

const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 1 day
const CACHE_VERSION = 2; // bump when the AreaStats shape changes, so old cached documents are ignored

/** Reads cached stats for a zip. Out: stats, or null if missing, expired, an older shape, or unreadable. */
async function readCache(zip: string): Promise<AreaStats | null> {
  try {
    const snap = await adminDb.collection("areaStats").doc(zip).get();
    if (!snap.exists) return null;

    const { data, updatedAt, version } = snap.data() as { data: AreaStats; updatedAt: number; version?: number };
    const isFresh = Date.now() - updatedAt < CACHE_MAX_AGE_MS;
    return isFresh && version === CACHE_VERSION ? data : null;
  } catch (error) {
    console.error("areaStats cache read failed:", error);
    return null;
  }
}

/** Saves stats for a zip. Failures are only logged, because the cache is just a speed-up. */
async function writeCache(zip: string, stats: AreaStats): Promise<void> {
  try {
    await adminDb.collection("areaStats").doc(zip).set({
      data: JSON.parse(JSON.stringify(stats)), // drops undefined values, which Firestore rejects
      updatedAt: Date.now(),
      version: CACHE_VERSION,
    });
  } catch (error) {
    console.error("areaStats cache write failed:", error);
  }
}

/** Stats for a zip: from the cache when fresh, otherwise freshly computed and cached. */
export async function getAreaStats(zip: string): Promise<AreaStats> {
  if (!/^\d{5}$/.test(zip)) throw new Error("Invalid ZIP code.");

  const cached = await readCache(zip);
  if (cached) return cached;

  const stats = await computeAreaStats(zip);

  // Do not cache a result where one source failed, or the gap would stay for a whole day.
  if (!stats.hpd.error && !stats.dob.error) await writeCache(zip, stats);

  return stats;
}