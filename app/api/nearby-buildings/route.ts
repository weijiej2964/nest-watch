import { NextRequest, NextResponse } from "next/server";
import {
  buildingsWhere,
  distanceKm,
  isPlaceholderBin,
  locateBuilding,
  neighbourZips,
  soqlQuote,
  zipFromAddress,
  type BuildingLocation,
} from "@/lib/buildingLocation";

type NearbyBuilding = {
  bin: string;
  address: string;
  zip: string | null;
  violations: number;
  openViolations: number;
  latestViolation: string | null;
  relation: "same street" | "nearby in ZIP";
};

const RESULTS = 6;

function normalizeStreet(value: string) {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .replace(/\b(\d+)(ST|ND|RD|TH)\b/g, "$1")
    .replace(/\b(STREET|ST)\b/g, "ST")
    .replace(/\b(AVENUE|AVE)\b/g, "AVE")
    .replace(/\b(ROAD|RD)\b/g, "RD")
    .replace(/\b(BOULEVARD|BLVD)\b/g, "BLVD")
    .replace(/\s+/g, " ")
    .trim();
}

function numericHouseNumber(value?: string) {
  const match = value?.match(/\d+/);
  return match ? Number(match[0]) : null;
}

const day = (value?: string) => value?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;

async function buildingsInZips(zips: string[]) {
  if (!zips.length) return [];
  return buildingsWhere(`zip in(${zips.map(soqlQuote).join(",")})`, {
    $order: "violation_count DESC",
    $limit: "3000",
  });
}

export async function GET(request: NextRequest) {
  const bin = request.nextUrl.searchParams.get("bin")?.trim();
  const address = request.nextUrl.searchParams.get("address")?.trim() ?? "";

  if (!bin || !/^\d{7}$/.test(bin)) {
    return NextResponse.json({ error: "A valid 7-digit BIN is required." }, { status: 400 });
  }

  const addressMatch = address.match(/^\s*(\d+[A-Z-]*)\s+(.+?)(?:,|$)/i);
  const targetNumber = numericHouseNumber(addressMatch?.[1]);
  const targetStreet = normalizeStreet(addressMatch?.[2] ?? "");
  const addressZip = zipFromAddress(address);

  try {
    // Locating the building gives distances to sort by, and a way out when the address ZIP has
    // no neighbours (10118 is only the Empire State Building) or the address has no ZIP at all.
    const locationPromise: Promise<BuildingLocation | null> = locateBuilding(bin, address).catch(() => null);
    const others = (list: Record<string, string>[]) =>
      list.filter((row) => row.bin && row.bin !== bin && !isPlaceholderBin(row.bin));

    let rows = addressZip ? await buildingsInZips([addressZip]).catch(() => []) : [];
    const location = await locationPromise;
    if (others(rows).length < RESULTS && location) {
      const zips = (await neighbourZips(location, address)).filter((zip) => zip !== addressZip);
      if (zips.length) rows = [...rows, ...(await buildingsInZips(zips))];
    }

    const results: NearbyBuilding[] = others(rows)
      .map((row) => {
        const number = numericHouseNumber(row.house);
        const sameStreet = Boolean(targetStreet && normalizeStreet(row.street ?? "") === targetStreet);
        const lat = Number(row.lat);
        const lon = Number(row.lon);
        const km =
          location && Number.isFinite(lat) && Number.isFinite(lon) && lat && lon
            ? distanceKm(location.lat, location.lon, lat, lon)
            : 50;
        // Same street sorts first, by how many house numbers away; then everything else by distance.
        const rank =
          sameStreet && targetNumber !== null && number !== null ? Math.abs(number - targetNumber) / 1000 : 10 + km;
        return {
          bin: row.bin,
          address: [row.house, row.street].filter(Boolean).join(" ") || `BIN ${row.bin}`,
          zip: row.zip_code?.trim() || addressZip,
          violations: Number(row.violation_count) || 0,
          openViolations: Number(row.open_count) || 0,
          latestViolation: day(row.latest),
          relation: sameStreet ? ("same street" as const) : ("nearby in ZIP" as const),
          rank,
        };
      })
      .sort((a, b) => a.rank - b.rank || b.openViolations - a.openViolations || b.violations - a.violations)
      .slice(0, RESULTS)
      .map((item) => {
        const { rank, ...building } = item;
        void rank;
        return building;
      });

    return NextResponse.json({ buildings: results, source: "NYC HPD Open Data" });
  } catch (error) {
    console.error("nearby-buildings failed:", error);
    return NextResponse.json({ error: "Could not load nearby buildings right now." }, { status: 500 });
  }
}
