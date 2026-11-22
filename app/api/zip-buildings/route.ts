import { NextRequest, NextResponse } from "next/server";
import { monthStart, soda, titleCase } from "@/lib/nycSoda";

/** A building with a clean-looking HPD record. */
export type SafeBuilding = { bin: string; address: string; total: number; open: number; last: string };

const CACHE_HEADERS = { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=86400" };

/**
 * GET /api/zip-buildings?zip=10025
 * The 5 "safest" buildings in a zip: fewest open violations, then fewest records overall,
 * then the longest time since the last one. Only buildings with at least one HPD record
 * in the last 3 years can appear, because buildings with no records are not in the data.
 */
export async function GET(request: NextRequest) {
  const zip = request.nextUrl.searchParams.get("zip");
  if (!zip || !/^\d{5}$/.test(zip)) {
    return NextResponse.json({ error: "A valid 5-digit zip is required." }, { status: 400 });
  }

  try {
    const rows = await soda("wvxf-dwi5", {
      $select: [
        "bin",
        "min(housenumber) as house",
        "min(streetname) as street",
        "count(*) as total_count",
        "sum(case(violationstatus='Open',1,true,0)) as open_count",
        "max(inspectiondate) as last_date",
      ].join(","),
      $where: `zip='${zip}' AND bin IS NOT NULL AND inspectiondate >= '${monthStart(36)}'`,
      $group: "bin",
      $order: "open_count ASC,total_count ASC,last_date ASC",
      $limit: "5",
    });

    const buildings: SafeBuilding[] = rows.map((row) => ({
      bin: row.bin,
      address: titleCase(`${row.house ?? ""} ${row.street ?? ""}`.trim()) || "Address unavailable",
      total: Number(row.total_count) || 0,
      open: Number(row.open_count) || 0,
      last: (row.last_date ?? "").slice(0, 10),
    }));

    return NextResponse.json({ buildings }, { headers: CACHE_HEADERS });
  } catch (error) {
    console.error("zip-buildings failed:", error);
    return NextResponse.json({ error: "Could not load buildings." }, { status: 500 });
  }
}