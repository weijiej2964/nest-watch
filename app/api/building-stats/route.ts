import { NextRequest, NextResponse } from "next/server";

export type StatRow = {
  source: "HPD" | "DOB";
  date: string; // YYYY-MM-DD (HPD: inspection date, DOB: issue date)
  category: string; // HPD: "Class A/B/C/I", DOB: violation type
  open: boolean;
  // HPD only
  issue?: string; // problem type, derived from the violation text
  story?: string; // floor
  apt?: string;
  rent?: boolean; // rent-impairing
  closed?: string | null; // date the status last changed, only for closed violations
  desc?: string;
};

const BASE = "https://data.cityofnewyork.us/resource";

async function soda(dataset: string, params: Record<string, string>) {
  const url = new URL(`${BASE}/${dataset}.json`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${dataset} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()) as Record<string, string>[];
}

// DOB dates come as YYYYMMDD, HPD as ISO timestamps.
function toIso(raw?: string): string | null {
  if (!raw) return null;
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(raw) ?? /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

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

export async function GET(request: NextRequest) {
  const bin = request.nextUrl.searchParams.get("bin");
  if (!bin || !/^\d{7}$/.test(bin)) {
    return NextResponse.json({ error: "A valid 7-digit BIN is required." }, { status: 400 });
  }

  const hpdQuery = (where: string) =>
    soda("wvxf-dwi5", {
      $select:
        "inspectiondate,class,violationstatus,currentstatusdate,novdescription,story,apartment,rentimpairing",
      $where: where,
      $order: "inspectiondate DESC",
      $limit: "5000",
    });

  const [hpd, dob] = await Promise.allSettled([
    hpdQuery(`bin='${bin}'`).catch(() => hpdQuery(`bin=${bin}`)),
    soda("hex3-52q6", {
      $select: "issue_date,violation_category,violation_type",
      $where: `bin='${bin}'`,
      $order: "issue_date DESC",
      $limit: "5000",
    }),
  ]);

  const rows: StatRow[] = [];

  if (hpd.status === "fulfilled") {
    for (const r of hpd.value) {
      const date = toIso(r.inspectiondate);
      if (!date || date < "1990-01-01") continue;
      const open = r.violationstatus === "Open";
      const closedIso = open ? null : toIso(r.currentstatusdate);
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
        closed: closedIso && closedIso >= date && closedIso < "2100" ? closedIso : null,
        desc: text.slice(0, 160),
      });
    }
  }

  if (dob.status === "fulfilled") {
    for (const r of dob.value) {
      const date = toIso(r.issue_date);
      if (!date) continue;
      const cat = (r.violation_category ?? "").toUpperCase();
      rows.push({
        source: "DOB",
        date,
        category:
          (r.violation_type ?? r.violation_category ?? "").split(/\s{2,}/)[0].trim() || "Unknown",
        // Assumption: DOB category text contains ACTIVE for unresolved records.
        open: cat.includes("ACTIVE"),
      });
    }
  }

  return NextResponse.json({
    rows,
    errors: { HPD: hpd.status === "rejected", DOB: dob.status === "rejected" },
    details: {
      HPD: hpd.status === "rejected" ? String(hpd.reason) : null,
      DOB: dob.status === "rejected" ? String(dob.reason) : null,
    },
  });
}