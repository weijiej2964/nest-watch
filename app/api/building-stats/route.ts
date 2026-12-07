import { NextRequest, NextResponse } from "next/server";

export type StatRow = {
  source: "HPD" | "DOB" | "311";
  date: string; // YYYY-MM-DD (HPD: inspection date, DOB: issue date, 311: created date)
  category: string; // HPD: "Class A/B/C/I", DOB: violation type, 311: complaint type
  open: boolean;
  // HPD only
  issue?: string; // problem type, derived from the violation text
  story?: string; // floor
  apt?: string;
  rent?: boolean; // rent-impairing
  closed?: string | null; // date the status last changed, only for closed records
  desc?: string;
};

const BASE = "https://data.cityofnewyork.us/resource";

// NYC Open Data often answers 503/429 when it is busy. Retries up to 3 times with a short wait.
// A free app token (NYC_OPEN_DATA_APP_TOKEN in .env.local) raises the limits and avoids most of these errors.
const RETRY_DELAYS_MS = [1500, 4000];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function soda(dataset: string, params: Record<string, string>) {
  const token = process.env.NYC_OPEN_DATA_APP_TOKEN;
  const headers: Record<string, string> = token ? { "X-App-Token": token } : {};

  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    if (attempt > 0) await sleep(RETRY_DELAYS_MS[attempt - 1]);
    try {
      const url = new URL(`${BASE}/${dataset}.json`);
      Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
      const res = await fetch(url, { cache: "no-store", headers, signal: AbortSignal.timeout(25000) });
      if (!res.ok) {
        const error = new Error(`${dataset} ${res.status}: ${(await res.text()).slice(0, 300)}`);
        if (res.status === 429 || res.status >= 500) { lastError = error; continue; }
        throw Object.assign(error, { fatal: true }); // 4xx: a retry will not help
      }
      return (await res.json()) as Record<string, string>[];
    } catch (error) {
      if ((error as { fatal?: boolean }).fatal || (error instanceof Error && error.name === "TimeoutError")) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

// DOB dates come as YYYYMMDD, HPD and 311 as ISO timestamps.
function toIso(raw?: string): string | null {
  if (!raw) return null;
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(raw) ?? /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

// Close date counts only if it is real and not before the issue date.
const validClose = (closed: string | null, date: string) =>
  closed && closed >= date && closed < "2100" ? closed : null;

// First match wins, so order matters.
const ISSUES: [string, RegExp][] = [
  ["Filings & postings", /REGISTRATION|\bPOST\b|\bFILE\b|NOTICE|CERTIF|\bSIGN\b|SUPERINTENDENT/],
  ["Heat & hot water", /\bHEAT|HOT WATER|BOILER/],
  ["Pests", /ROACH|\bMICE\b|\bMOUSE\b|\bRATS?\b|VERMIN|INSECT|BED ?BUG|RODENT/],
  ["Lead paint", /\bLEAD\b/],
  ["Smoke & CO detectors", /SMOKE|CARBON MONOXIDE|DETECT/],
  ["Mold & leaks", /MOLD|LEAK|MILDEW|DAMP|SEEP|WATER/],
  ["Plumbing & gas", /PLUMB|TOILET|SINK|FAUCET|PIPE|DRAIN|\bGAS\b|SEWER|BATHTUB|SHOWER/],
  ["Electrical & lighting", /ELECTR|LIGHT|WIRING|OUTLET|FIXTURE|SWITCH/],
  ["Doors, locks & windows", /DOOR|LOCK|WINDOW|GUARD|INTERCOM|BUZZER|MAILBOX/],
  ["Floors, stairs & fire escape", /FLOOR|STAIR|FIRE ESCAPE|HANDRAIL|BANISTER|TREAD/],
  ["Paint & plaster", /PAINT|PLASTER|CEILING|\bWALL/],
  ["Garbage & sanitation", /GARBAGE|REFUSE|RECEPTACLE|SANIT|CLEAN|DEBRIS/],
];

function classify(text: string): string {
  const t = text.toUpperCase();
  for (const [name, re] of ISSUES) if (re.test(t)) return name;
  return "Other";
}

/* ---------- One loader per source ---------- */

async function hpdRows(bin: string): Promise<StatRow[]> {
  const query = (where: string) =>
    soda("wvxf-dwi5", {
      $select: "inspectiondate,class,violationstatus,currentstatusdate,novdescription,story,apartment,rentimpairing",
      $where: where,
      $order: "inspectiondate DESC",
      $limit: "5000",
    });
  const data = await query(`bin='${bin}'`).catch(() => query(`bin=${bin}`));

  const rows: StatRow[] = [];
  for (const r of data) {
    const date = toIso(r.inspectiondate);
    if (!date || date < "1990-01-01") continue;
    const open = r.violationstatus === "Open";
    const text = (r.novdescription ?? "").replace(/\s+/g, " ").trim();
    rows.push({
      source: "HPD",
      date,
      category: `Class ${r.class ?? "?"}`,
      open,
      issue: classify(text),
      story: r.story?.trim() || undefined,
      apt: r.apartment?.trim() || undefined,
      rent: r.rentimpairing === "Y",
      closed: open ? null : validClose(toIso(r.currentstatusdate), date),
      desc: text.slice(0, 160),
    });
  }
  return rows;
}

// Same dataset as the "DOB overview" tab (/api/violations): DOB Violations, filtered by BIN.
// If your /api/violations route uses a different dataset id, put that id here.
const DOB_DATASET = "3h2n-5cm9";

async function dobRows(bin: string): Promise<StatRow[]> {
  const data = await soda(DOB_DATASET, {
    $select: "issue_date,violation_category,violation_type,violation_type_code,description,disposition_date",
    $where: `bin='${bin}'`,
    $order: "issue_date DESC",
    $limit: "5000",
  });

  const rows: StatRow[] = [];
  for (const r of data) {
    const date = toIso(r.issue_date);
    if (!date || date < "1900-01-01") continue;
    // DOB category text contains ACTIVE for unresolved records (e.g. "V*-DOB VIOLATION - ACTIVE").
    const open = (r.violation_category ?? "").toUpperCase().includes("ACTIVE");
    rows.push({
      source: "DOB",
      date,
      category: (r.violation_type || r.violation_type_code || "").split(/\s{2,}/)[0].trim() || "Unknown",
      open,
      closed: open ? null : validClose(toIso(r.disposition_date), date),
      desc: (r.description ?? "").replace(/\s+/g, " ").trim().slice(0, 160),
    });
  }
  return rows;
}

// 311 has no BIN column, only the tax lot (BBL). Find the lot from the building footprint,
// and fall back to the HPD record (borough + block + lot).
async function lotForBin(bin: string): Promise<{ bbl: string | null; failed: boolean }> {
  let failed = false;

  try {
    const f = await soda("5zhs-2jue", { $select: "base_bbl", $where: `bin='${bin}'`, $limit: "1" });
    const digits = (f[0]?.base_bbl ?? "").split(".")[0].replace(/\D/g, "");
    if (digits.length === 10) return { bbl: digits, failed: false };
  } catch {
    failed = true;
  }

  try {
    const h = await soda("wvxf-dwi5", { $select: "boroid,block,lot", $where: `bin='${bin}'`, $limit: "1" });
    const r = h[0];
    if (r?.boroid && r.block && r.lot) {
      return { bbl: `${r.boroid}${r.block.padStart(5, "0")}${r.lot.padStart(4, "0")}`, failed: false };
    }
  } catch {
    failed = true;
  }

  return { bbl: null, failed };
}

async function rows311(bin: string): Promise<StatRow[]> {
  const { bbl, failed } = await lotForBin(bin);
  if (!bbl) {
    // Only an empty result when the lookups worked and found nothing. A failed lookup is an error.
    if (failed) throw new Error("Could not find the tax lot for this building.");
    return [];
  }

  const data = await soda("erm2-nwe9", {
    $select: "created_date,closed_date,status,complaint_type,descriptor",
    $where: `bbl='${bbl}'`,
    $order: "created_date DESC",
    $limit: "5000",
  });

  const rows: StatRow[] = [];
  for (const r of data) {
    const date = toIso(r.created_date);
    if (!date || date < "2000-01-01") continue;
    const open = (r.status ?? "").toLowerCase() !== "closed";
    const type = (r.complaint_type ?? "").trim() || "Unknown";
    rows.push({
      source: "311",
      date,
      category: type,
      open,
      issue: type,
      closed: open ? null : validClose(toIso(r.closed_date), date),
      desc: (r.descriptor ?? "").trim().slice(0, 160),
    });
  }
  return rows;
}

/** GET /api/building-stats?bin=1234567&source=HPD|DOB|311 (one source per request, so tabs load separately). */
export async function GET(request: NextRequest) {
  const bin = request.nextUrl.searchParams.get("bin");
  const source = request.nextUrl.searchParams.get("source");
  if (!bin || !/^\d{7}$/.test(bin)) {
    return NextResponse.json({ error: "A valid 7-digit BIN is required." }, { status: 400 });
  }
  if (source !== "HPD" && source !== "DOB" && source !== "311") {
    return NextResponse.json({ error: "Unknown source." }, { status: 400 });
  }

  try {
    const rows = source === "HPD" ? await hpdRows(bin) : source === "DOB" ? await dobRows(bin) : await rows311(bin);
    return NextResponse.json({ rows });
  } catch (error) {
    console.error(`building-stats ${source} failed:`, error);
    return NextResponse.json({ error: `${source} data could not be loaded.` }, { status: 502 });
  }
}