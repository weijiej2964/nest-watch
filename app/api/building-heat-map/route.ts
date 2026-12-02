import { NextRequest, NextResponse } from "next/server";
import { soda, titleCase } from "@/lib/nycSoda";

export type BuildingHeatMapPoint = {
  bin: string;
  address: string;
  lat: number;
  lon: number;
  violations: number;
  openViolations: number;
  isSubject: boolean;
};

export type BuildingComparison = {
  block: string;
  peerCount: number;
  subjectViolations: number;
  peerAverage: number;
  difference: number;
};

type HpdRow = Record<string, string>;

const CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
};

function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const radians = (value: number) => (value * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const deltaLat = radians(lat2 - lat1);
  const deltaLon = radians(lon2 - lon1);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(radians(lat1)) *
      Math.cos(radians(lat2)) *
      Math.sin(deltaLon / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.sqrt(a));
}

function makeAddress(row: HpdRow) {
  return (
    titleCase(
      [row.house, row.street]
        .map((value) => value?.trim())
        .filter(Boolean)
        .join(" "),
    ) || `BIN ${row.bin}`
  );
}

export async function GET(request: NextRequest) {
  const bin = request.nextUrl.searchParams.get("bin")?.trim();
  if (!bin || !/^\d{7}$/.test(bin)) {
    return NextResponse.json(
      { error: "A valid 7-digit BIN is required." },
      { status: 400 },
    );
  }

  try {
    const targetRows = await soda("wvxf-dwi5", {
      $select:
        "bin,zip,boro,block,latitude,longitude,min(housenumber) as house,min(streetname) as street",
      $where: `bin='${bin}' AND latitude IS NOT NULL AND longitude IS NOT NULL`,
      $group: "bin,zip,boro,block,latitude,longitude",
      $limit: "1",
    });
    const target = targetRows[0];
    const targetLat = Number(target?.latitude);
    const targetLon = Number(target?.longitude);
    const zip = target?.zip?.trim();
    const boro = target?.boro?.trim();
    const block = target?.block?.trim();

    if (!target || !zip || !Number.isFinite(targetLat) || !Number.isFinite(targetLon)) {
      return NextResponse.json(
        { error: "Location data is unavailable for this building." },
        { status: 404 },
      );
    }

    const groupedFields = [
      "bin",
      "min(housenumber) as house",
      "min(streetname) as street",
      "max(latitude) as lat",
      "max(longitude) as lon",
      "count(*) as violation_count",
      "sum(case(violationstatus='Open',1,true,0)) as open_count",
    ].join(",");

    const [rows, blockRows] = await Promise.all([
      soda("wvxf-dwi5", {
        $select: groupedFields,
        $where: `zip='${zip}' AND latitude IS NOT NULL AND longitude IS NOT NULL`,
        $group: "bin",
        $limit: "1000",
      }),
      boro && block
        ? soda("wvxf-dwi5", {
            $select: groupedFields,
            $where: `boro='${boro}' AND block='${block}'`,
            $group: "bin",
            $limit: "1000",
          })
        : Promise.resolve([] as HpdRow[]),
    ]);

    const points: BuildingHeatMapPoint[] = rows
      .map((row) => ({
        bin: row.bin,
        address: makeAddress(row),
        lat: Number(row.lat),
        lon: Number(row.lon),
        violations: Number(row.violation_count) || 0,
        openViolations: Number(row.open_count) || 0,
        isSubject: row.bin === bin,
      }))
      .filter(
        (point) =>
          point.bin &&
          Number.isFinite(point.lat) &&
          Number.isFinite(point.lon) &&
          distanceKm(targetLat, targetLon, point.lat, point.lon) <= 2.5,
      )
      .sort((a, b) => b.violations - a.violations);

    if (!points.some((point) => point.isSubject)) {
      points.unshift({
        bin,
        address: makeAddress({ ...target, bin }),
        lat: targetLat,
        lon: targetLon,
        violations: 0,
        openViolations: 0,
        isSubject: true,
      });
    }

    const subjectBlockRow = blockRows.find((row) => row.bin === bin);
    const peers = blockRows.filter((row) => row.bin && row.bin !== bin);
    const subjectViolations = Number(subjectBlockRow?.violation_count) || 0;
    const peerAverage = peers.length
      ? peers.reduce((sum, row) => sum + (Number(row.violation_count) || 0), 0) / peers.length
      : 0;
    const comparison: BuildingComparison | null =
      block && peers.length
        ? {
            block,
            peerCount: peers.length,
            subjectViolations,
            peerAverage: Math.round(peerAverage * 10) / 10,
            difference: Math.round((peerAverage - subjectViolations) * 10) / 10,
          }
        : null;

    return NextResponse.json(
      {
        center: { lat: targetLat, lon: targetLon },
        zip,
        points,
        comparison,
      },
      { headers: CACHE_HEADERS },
    );
  } catch (error) {
    console.error("building-heat-map failed:", error);
    return NextResponse.json(
      { error: "Could not load nearby violation data." },
      { status: 500 },
    );
  }
}
