import { NextResponse } from "next/server";
import { monthStart, soda } from "@/lib/nycSoda";

/** One zip code on the map. */
export type ZipPoint = {
  zip: string;
  lat: number;
  lon: number;
  areaKm2: number;
  current: number; // HPD violations in the latest 12 complete months
  previous: number; // the 12 months before that
  open: number; // still open, last 24 months
};

const CACHE_HEADERS = { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" };

/**
 * GET /api/zip-map
 * Joins two small tables: zip centroids (ZCTA) and HPD violation counts grouped by zip.
 * The grouping happens inside NYC Open Data, so we only download ~200 rows.
 */
export async function GET() {
  const thisMonth = monthStart(0);
  const start12 = monthStart(12);
  const start24 = monthStart(24);

  try {
    const [zctas, counts] = await Promise.all([
      soda("35j5-n34v", { $select: "zcta5,centlat,centlon,arealand", $limit: "1000" }),
      soda("wvxf-dwi5", {
        $select: [
          "zip",
          `sum(case(inspectiondate >= '${start12}',1,true,0)) as current_count`,
          `sum(case(inspectiondate < '${start12}',1,true,0)) as previous_count`,
          "sum(case(violationstatus='Open',1,true,0)) as open_count",
        ].join(","),
        $where: `inspectiondate >= '${start24}' AND inspectiondate < '${thisMonth}'`,
        $group: "zip",
        $limit: "1000",
      }),
    ]);

    const countsByZip = new Map(counts.map((row) => [row.zip, row]));
    const points: ZipPoint[] = [];

    for (const zcta of zctas) {
      const row = countsByZip.get(zcta.zcta5);
      const lat = Number(zcta.centlat);
      const lon = Number(zcta.centlon);
      const insideNyc = lat > 40.4 && lat < 41 && lon > -74.3 && lon < -73.6;
      if (!row || !insideNyc) continue;

      points.push({
        zip: zcta.zcta5,
        lat,
        lon,
        areaKm2: Number(zcta.arealand) / 1_000_000,
        current: Number(row.current_count) || 0,
        previous: Number(row.previous_count) || 0,
        open: Number(row.open_count) || 0,
      });
    }

    return NextResponse.json({ points }, { headers: CACHE_HEADERS });
  } catch (error) {
    console.error("zip-map failed:", error);
    return NextResponse.json({ error: "Could not load map data." }, { status: 500 });
  }
}