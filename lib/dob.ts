import type { Dataset } from "@/types/areaTypes";
import { getTodayDate } from "@/lib/areaStatsHelper";

const DOB_URL = "https://data.cityofnewyork.us/resource/eabe-havv.json";

const CATEGORY_LABELS: Record<string, string> = {
  // Accidents, construction, and general complaints
  "1": "Accident - Construction/Plumbing",
  "2": "Accident - To Public",
  "3": "Adjacent Buildings - Not Protected",
  "4": "After Hours Work - Illegal",
  "5": "Permit - None",
  "6": "Construction - Change Grade/Watercourse",
  "7": "Construction - Change Watercourse",
  "8": "Contractor's Sign - None",
  "9": "Debris - Excessive",
  "10": "Debris/Building - Falling or in Danger",
  "11": "Demolition - No Permit",
  "12": "Demolition - Unsafe/Illegal",
  "13": "Elevator Readiness - None",
  "14": "Excavation - Undermining Adjacent Building",
  "15": "Fence - None/Inadequate/Illegal",
  "16": "Inadequate Support/Shoring",
  "17": "Material/Personnel Hoist - No Permit",
  "18": "Material Storage - Unsafe",
  "19": "Mechanical Demolition - Illegal",

  // Categories beginning with 1
  "1A": "Illegal Conversion - Commercial to Residential",
  "1B": "Illegal Tree Removal/Topographical Change",
  "1C": "Disaster Damage Assessment",
  "1D": "Con Edison Referral",
  "1E": "Suspended Scaffold - Unsafe/No Permit",
  "1F": "Crane Inspection Noncompliance",
  "1G": "Stalled Construction Site",
  "1H": "Emergency Asbestos Inspection",
  "1J": "Gas Piping Removed Without Permit",
  "1K": "Bowstring Truss Tracking",
  "1L": "Gas Utility Referral",
  "1U": "Special Operations Compliance Inspection",
  "1V": "Electrical Enforcement Work Order",
  "1W": "Plumbing Enforcement Work Order",
  "1X": "Construction Enforcement Work Order",
  "1Y": "Enforcement Work Order",
  "1Z": "Enforcement Work Order",

  // Buildings, occupancy, safety, and compliance
  "20": "Landmark Building - Illegal Work",
  "21": "Safety Net/Guard Rail - Defective or Missing",
  "22": "Safety Netting - Missing",
  "23": "Sidewalk Shed/Scaffold - Defective or Missing",
  "24": "Sidewalk Shed - Missing",
  "25": "Warning Signs/Lights - Missing",
  "26": "Watchman - Missing",
  "27": "Auto Repair - Illegal",
  "28": "Building in Danger of Collapse",
  "29": "Building Vacant, Open, and Unguarded",
  "2A": "Posted Notice or Order Removed/Tampered",
  "2B": "Failure to Comply with Vacate Order",
  "2C": "Smoking on Construction Site",
  "2D": "Missing No-Smoking Signs",
  "2E": "Full Demolition Notification Tracking",
  "2F": "Building Under Structural Monitoring",
  "2G": "Illegal Advertising Sign/Billboard",
  "2H": "Second Avenue Subway Construction",
  "2J": "Sandy - Building Destroyed",
  "2K": "Structurally Compromised Building",
  "2L": "Unsafe Facade Notification",
  "2M": "Monopole Tracking Complaint",
  "2N": "COVID-19 Executive Order",
  "2P": "Facade Unit Compliance Inspection",

  "30": "Building Shaking/Vibrating",
  "31": "Certificate of Occupancy Missing/Illegal",
  "32": "Certificate of Occupancy Noncompliance",
  "33": "Commercial Use - Illegal",
  "34": "Compactor Room/Refuse Chute - Illegal",
  "35": "Curb Cut/Driveway/Carport - Illegal",
  "36": "Driveway/Carport - Illegal",
  "37": "Egress - Blocked or Improper",
  "38": "Egress - Improper Exit Door",
  "39": "Egress - No Secondary Means",
  "3A": "Unlicensed/Illegal Electrical Work",
  "3B": "Routine Inspection",
  "3C": "Plan Compliance Inspection",
  "3D": "Bicycle Access Waiver - Elevator Safety",
  "3E": "Bicycle Access Waiver - Alternate Parking",
  "3G": "Restroom Noncompliance",
  "3H": "DCP/BSA Compliance Inspection",

  // Structural, residential, and commercial complaints
  "40": "Falling Building Part",
  "41": "Building Part in Danger of Falling",
  "42": "Fence - Illegal",
  "43": "Structural Stability Affected",
  "44": "Fireplace/Wood Stove - Illegal",
  "45": "Illegal Conversion",
  "46": "PA Permit - Missing",
  "47": "PA Permit Noncompliance",
  "48": "Residential Use - Illegal",
  "49": "Storefront/Business Sign - Illegal",
  "4A": "Illegal Hotel Rooms in Residential Buildings",
  "4B": "Professional Certification Compliance Audit",
  "4E": "Stalled Sites Tracking",
  "4G": "Illegal Conversion - No Access Follow-Up",
  "4H": "V.E.S.T. Program",
  "4J": "M.A.R.C.H. Interagency Program",
  "4K": "Construction Safety - DM Tracking",
  "4L": "Construction Safety - High-Rise Tracking",
  "4M": "Construction Safety - Low-Rise Tracking",
  "4N": "Retaining Wall Tracking",
  "4P": "Legal/Padlock Tracking",
  "4S": "Sustainability Enforcement Work Order",
  "4W": "Woodside Settlement Project",
  "4X": "After Hours Work - With Permit",

  // Signs, fire safety, boilers, and electrical
  "50": "Sign Falling or Illegal Sign Work",
  "51": "Illegal Social Club",
  "52": "Sprinkler System - Inadequate",
  "53": "Vent/Exhaust - Illegal or Improper",
  "54": "Wall/Retaining Wall - Bulging or Cracked",
  "55": "Zoning - Nonconforming",
  "56": "Boiler - Fumes/Smoke/Carbon Monoxide",
  "57": "Boiler - Illegal",
  "58": "Boiler - Defective/Inoperative/No Permit",
  "59": "Electrical Wiring - Defective or Exposed",
  "5A": "Joint FDNY/DOB Inspection Request",
  "5B": "Lightweight Materials Noncompliance",
  "5C": "Structural Stability - New Construction",
  "5D": "Vertical Enlargement Noncompliance",
  "5E": "Amusement Ride Accident/Incident",
  "5F": "Compliance Inspection",
  "5G": "Unlicensed/Illegal Work in Progress",
  "5H": "Illegal Activity",
  "5J": "Multi-Agency Joint Inspection",

  // Electrical, plumbing, elevators, and cranes
  "60": "Electrical Work - Improper",
  "61": "Unlicensed Electrical Work in Progress",
  "62": "Elevator - Dangerous Condition",
  "63": "Elevator - Defective/Inoperative",
  "64": "Elevator Shaft - Open and Unguarded",
  "65": "Gas Hookup/Piping - Illegal or Defective",
  "66": "Plumbing Work - Illegal/No Permit",
  "67": "Crane - Unsafe/Illegal/No Permit",
  "68": "Crane/Scaffold - Unsafe Operations",
  "69": "Crane/Scaffold - Unsafe Installation",
  "6A": "Vesting Inspection",
  "6B": "Homeless Shelter - Plumbing Inspection",
  "6C": "Homeless Shelter - Construction Inspection",
  "6D": "Homeless Shelter - Electrical Inspection",
  "6M": "Multiple Elevators on Property",
  "6S": "Single Elevator/No Alternate Service",
  "6V": "Tenant Safety Inspection",
  "6W": "Tenant Safety - Posting/Distribution Failure",
  "6X": "Work Without Permits Compliance",
  "6Y": "Local Law Audits",
  "6Z": "Training Compliance",

  // Occupancy, maintenance, and additional enforcement
  "70": "Suspended Scaffold - No Work in Progress",
  "71": "SRO - Illegal Work/Occupancy Change",
  "72": "SRO - Occupancy/Use Change",
  "73": "Failure to Maintain",
  "74": "Illegal Commercial/Manufacturing Use",
  "75": "Adult Establishment",
  "76": "Unlicensed/Illegal Plumbing Work",
  "77": "Handicap Access Noncompliance",
  "78": "Privately Owned Public Space Noncompliance",
  "79": "Parking Lot Lights Shining on Building",
  "7A": "Integrity Complaint Referral",
  "7B": "Illegal Commercial Use in C1/C2 Zone",
  "7F": "Construction Safety Enforcement Tracking",
  "7G": "Construction Safety Enforcement Sweep",
  "7J": "Work Without Permit - Occupied Multiple Dwelling",
  "7K": "Local Law 188/17 Compliance Inspection",
  "7L": "DOHMH Referral - Tenant Protection",
  "7N": "Public Space Compliance Inspection",

  // Elevators, boilers, construction, and miscellaneous
  "80": "Elevator - Not Inspected/Illegal/No Permit",
  "81": "Elevator Accident",
  "82": "Boiler Accident/Explosion",
  "83": "Construction Beyond Approved Plans/Permits",
  "84": "Facade - Defective/Cracking",
  "85": "Failure to Retain Water/Improper Drainage",
  "86": "Work Contrary to Stop Work Order",
  "87": "Deck Safety Inspection Request",
  "88": "Safety Net/Guard Rail - Defective or Missing",
  "89": "Crane/Derrick/Suspension Accident",
  "8A": "Construction Safety Compliance Action",
  "90": "Unlicensed/Illegal Activity",
  "91": "Site Conditions Endangering Workers",
  "92": "Illegal Conversion of Industrial Space",
  "93": "Retaining Wall Safety Inspection Request",
  "94": "Plumbing - Defective/Leaking/Unmaintained",
  "95": "Bronx Second Offense Pilot Project",
  "96": "Unlicensed Boiler/Electrical/Plumbing/Sign Work",
  "97": "Other Agency Jurisdiction",
  "98": "Refer to Operations for Determination",
  "99": "Other",
};

function getHeaders() {
  return {
    "User-Agent": "nest-watch/1.0",
    Accept: "application/json",
  };
}

function assertZip(zip: string) {
  if (!/^\d{5}$/.test(zip)) {
    throw new Error(`Invalid zip: ${zip}`);
  }
}

function parseDobDate(text: string) {
  const [m, d, y] = (text ?? "").split("/").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

async function getDOBCounts(zip: string) {
  assertZip(zip);
  const thisYear = getTodayDate().getUTCFullYear();

  const url = new URL(DOB_URL);

  url.searchParams.set(
    "$select",
    "date_entered,status,complaint_category,count(*) as total",
  );

  url.searchParams.set(
    "$where",
    [
      `zip_code='${zip}'`,
      `(date_entered like '%/${thisYear - 1}' OR date_entered like '%/${thisYear}')`,
    ].join(" AND "),
  );

  url.searchParams.set("$group", "date_entered,status,complaint_category");
  url.searchParams.set("$limit", "50000");

  const response = await fetch(url, { headers: getHeaders() });

  if (!response.ok) {
    const body = await response.text();
    console.error("DOB error body:", body);
    console.error("URL used:", response.url);
    throw new Error(`DOB request failed: ${response.status}`);
  }

  const rows = await response.json();

  return rows.map((row: any) => ({
    date: parseDobDate(row.date_entered),
    open: row.status === "ACTIVE",
    category: row.complaint_category as string,
    total: Number(row.total),
  }));
}

async function getDOBByRecents(zip: string) {
  assertZip(zip);
  const today = getTodayDate();

  const monthFilters = [0, 1, 2].map((back) => {
    const d = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - back, 1),
    );
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    return `date_entered like '${mm}/%/${d.getUTCFullYear()}'`;
  });

  const url = new URL(DOB_URL);

  url.searchParams.set(
    "$select",
    "complaint_number,date_entered,status,complaint_category,house_number,house_street",
  );
  url.searchParams.set(
    "$where",
    `zip_code='${zip}' AND (${monthFilters.join(" OR ")})`,
  );
  url.searchParams.set("$limit", "5000");

  const res = await fetch(url, { headers: getHeaders() });

  if (!res.ok) {
    throw new Error(`DOB request failed: ${res.status}`);
  }

  const data = await res.json();

  return data
    .map((row: any) => ({ ...row, date: parseDobDate(row.date_entered) }))
    .filter((row: any) => !Number.isNaN(row.date.getTime()))
    .sort((a: any, b: any) => b.date.getTime() - a.date.getTime())
    .slice(0, 10);
}

export async function getDOBZipData(zip: string): Promise<Dataset> {
  const today = getTodayDate();
  const start = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1),
  );

  const counts = (await getDOBCounts(zip)).filter(
    (c: any) => c.date >= start && c.date <= today,
  );

  const monthly: number[] = Array(12).fill(0);
  const byLabel = new Map<string, number>();
  let total = 0;
  let open = 0;

  for (const c of counts) {
    const i =
      (c.date.getUTCFullYear() - start.getUTCFullYear()) * 12 +
      c.date.getUTCMonth() -
      start.getUTCMonth();

    monthly[i] += c.total;
    total += c.total;
    if (c.open) open += c.total;

    const label = CATEGORY_LABELS[c.category] ?? "Other";
    byLabel.set(label, (byLabel.get(label) ?? 0) + c.total);
  }

  const sorted = [...byLabel]
    .filter(([label]) => label !== "Other")
    .sort((a, b) => b[1] - a[1]);

  const breakdown = [
    ...sorted.slice(0, 3).map(([label, value]) => ({ label, value })),
    {
      label: "Other",
      value:
        (byLabel.get("Other") ?? 0) +
        sorted.slice(3).reduce((sum, [, v]) => sum + v, 0),
    },
  ];

  // recents
  const data = await getDOBByRecents(zip);
  const recent = data.map((row: any) => {
    const code = row.complaint_category as string;
    return {
      id: row.complaint_number ?? `${row.house_number}-${row.date_entered}`,
      date: row.date.toISOString().slice(0, -1), // same style as the HPD dates
      title: CATEGORY_LABELS[code] ?? "Other complaint",
      address: `${row.house_number ?? ""} ${row.house_street ?? ""}`.trim(),
      open: row.status === "ACTIVE",
    };
  });

  return { total, open, breakdown, monthly, recent };
}
