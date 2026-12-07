import { NextRequest, NextResponse } from "next/server";
import { titleCase } from "@/lib/nycSoda";
import {
  buildingsWhere,
  distanceKm,
  isPlaceholderBin,
  locateBuilding,
  neighbourZips,
  soqlQuote,
} from "@/lib/buildingLocation";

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
  const address = request.nextUrl.searchParams.get("address")?.trim() ?? "";
  if (!bin || !/^\d{7}$/.test(bin)) {
    return NextResponse.json({ error: "A valid 7-digit BIN is required." }, { status: 400 });
  }

  const target = await locateBuilding(bin, address);
  if (!target) {
    return NextResponse.json({ error: "Location data is unavailable for this building." }, { status: 404 });
  }
  const { lat: targetLat, lon: targetLon, boroid, block } = target;
  const subjectPoint: BuildingHeatMapPoint = {
    bin,
    address: makeAddress({ house: target.house ?? "", street: target.street ?? "", bin }),
    lat: targetLat,
    lon: targetLon,
    violations: 0,
    openViolations: 0,
    isSubject: true,
  };

  // The map and the block comparison load side by side; either one failing leaves the other intact.
  const [mapResult, blockResult] = await Promise.allSettled([
    neighbourZips(target, address).then((zips) =>
      zips.length
        ? buildingsWhere(
            `zip in(${zips.map(soqlQuote).join(",")}) AND latitude IS NOT NULL AND longitude IS NOT NULL`,
            { $order: "violation_count DESC", $limit: "1500" },
          )
        : [],
    ),
    boroid && block
      ? buildingsWhere(`boroid=${soqlQuote(boroid)} AND block=${soqlQuote(block)}`, { $limit: "1000" })
      : Promise.resolve([] as HpdRow[]),
  ]);
  if (mapResult.status === "rejected") console.error("building-heat-map: map query failed:", mapResult.reason);
  if (blockResult.status === "rejected") console.error("building-heat-map: block query failed:", blockResult.reason);

  const rows = mapResult.status === "fulfilled" ? mapResult.value : [];
  const blockRows = blockResult.status === "fulfilled" ? blockResult.value : [];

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
        !isPlaceholderBin(point.bin) &&
        Number.isFinite(point.lat) &&
        Number.isFinite(point.lon) &&
        distanceKm(targetLat, targetLon, point.lat, point.lon) <= 2.5,
    )
    .sort((a, b) => b.violations - a.violations);

  if (!points.some((point) => point.isSubject)) points.unshift(subjectPoint);

  const subjectBlockRow = blockRows.find((row) => row.bin === bin);
  const peers = blockRows.filter((row) => row.bin && row.bin !== bin && !isPlaceholderBin(row.bin));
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

  const partial = mapResult.status === "rejected" || blockResult.status === "rejected";
  return NextResponse.json(
    {
      center: { lat: targetLat, lon: targetLon },
      zip: target.zip,
      points,
      comparison,
      comparisonFailed: blockResult.status === "rejected",
      mapFailed: mapResult.status === "rejected",
    },
    // Don't let a CDN hold on to a half-loaded answer.
    { headers: partial ? { "Cache-Control": "no-store" } : CACHE_HEADERS },
  );
}
