import { soda } from "@/lib/nycSoda";
import { search as photonSearch } from "@/lib/photon";

/** Where a building is, and which tax block it sits on (block is HPD-style: no leading zeros). */
export type BuildingLocation = {
  lat: number;
  lon: number;
  zip: string | null;
  boroid: string | null;
  block: string | null;
  house?: string;
  street?: string;
  source: "hpd" | "geosearch" | "photon";
};

/** Quotes a value for a SoQL string literal. */
export const soqlQuote = (value: string) => `'${value.replace(/'/g, "''")}'`;

/** Last 5-digit number in an address, e.g. "350 5th Ave, New York, NY 10118" -> "10118". */
export const zipFromAddress = (address: string) => address.match(/\b(\d{5})\b(?:[^\d]*$|$)/)?.[1] ?? null;

// BINs like 1000000 are HPD placeholders for "unknown building", not real buildings.
export const isPlaceholderBin = (bin: string) => /^\d000000$/.test(bin);

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const radians = (value: number) => (value * Math.PI) / 180;
  const deltaLat = radians(lat2 - lat1);
  const deltaLon = radians(lon2 - lon1);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(deltaLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/** HPD's own record for the building. Null when HPD has none (offices, landmarks, new builds) or is down. */
async function fromHpd(bin: string): Promise<BuildingLocation | null> {
  try {
    const rows = await soda("wvxf-dwi5", {
      $select: "bin,zip,boroid,block,latitude,longitude,min(housenumber) as house,min(streetname) as street",
      $where: `bin='${bin}' AND latitude IS NOT NULL AND longitude IS NOT NULL`,
      $group: "bin,zip,boroid,block,latitude,longitude",
      $limit: "1",
    });
    const row = rows[0];
    const lat = Number(row?.latitude);
    const lon = Number(row?.longitude);
    if (!row || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return {
      lat,
      lon,
      zip: row.zip?.trim() || null,
      boroid: row.boroid?.trim() || null,
      block: row.block?.trim() || null,
      house: row.house,
      street: row.street,
      source: "hpd",
    };
  } catch (error) {
    console.warn("buildingLocation: HPD lookup failed, trying the geocoder.", error);
    return null;
  }
}

/** NYC Planning's geocoder. Also returns the BBL, so we get the tax block too. */
async function fromGeoSearch(address: string): Promise<BuildingLocation | null> {
  const url = new URL("https://geosearch.planninglabs.nyc/v2/search");
  url.searchParams.set("text", address);
  url.searchParams.set("size", "1");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(10000) });
      if (!response.ok) continue;
      const feature = (await response.json())?.features?.[0];
      const [lon, lat] = feature?.geometry?.coordinates ?? [];
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
      const bbl: string = feature.properties?.addendum?.pad?.bbl ?? "";
      return {
        lat,
        lon,
        zip: feature.properties?.postalcode ?? zipFromAddress(address),
        boroid: bbl.length === 10 ? bbl[0] : null,
        block: bbl.length === 10 ? String(Number(bbl.slice(1, 6))) : null,
        house: feature.properties?.housenumber,
        street: feature.properties?.street,
        source: "geosearch",
      };
    } catch {
      // try again, then give up
    }
  }
  return null;
}

/** Photon (OpenStreetMap) as a last resort: coordinates and ZIP, no tax block. */
async function fromPhoton(address: string): Promise<BuildingLocation | null> {
  try {
    const feature = (await photonSearch(address))?.features?.[0];
    const [lon, lat] = feature?.geometry?.coordinates ?? [];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return {
      lat,
      lon,
      zip: feature.properties?.postcode ?? zipFromAddress(address),
      boroid: null,
      block: null,
      house: feature.properties?.housenumber,
      street: feature.properties?.street,
      source: "photon",
    };
  } catch {
    return null;
  }
}

/** Finds a building: HPD record first, then NYC GeoSearch, then Photon. Null only if all three fail. */
export async function locateBuilding(bin: string, address: string): Promise<BuildingLocation | null> {
  return (
    (await fromHpd(bin)) ??
    (address ? (await fromGeoSearch(address)) ?? (await fromPhoton(address)) : null)
  );
}

/**
 * ZIPs to search for neighbours: the building's own ZIP plus any ZIP used on its tax block.
 * Some ZIPs hold a single building (10118 is just the Empire State Building), so the block's ZIPs
 * are what give such a building a neighbourhood.
 */
export async function neighbourZips(location: BuildingLocation, address = ""): Promise<string[]> {
  const zips = [location.zip, zipFromAddress(address)];
  if (location.boroid && location.block) {
    try {
      const rows = await soda("wvxf-dwi5", {
        $select: "zip,count(*) as n",
        $where: `boroid=${soqlQuote(location.boroid)} AND block=${soqlQuote(location.block)}`,
        $group: "zip",
        $order: "n DESC",
        $limit: "5",
      });
      zips.push(...rows.map((row) => row.zip));
    } catch {
      // the building's own ZIP is still something
    }
  }
  return [
    ...new Set(
      zips.map((zip) => zip?.trim()).filter((zip): zip is string => Boolean(zip && /^\d{5}$/.test(zip))),
    ),
  ].slice(0, 4);
}

const GROUPED_FIELDS = [
  "bin",
  "min(housenumber) as house",
  "min(streetname) as street",
  "min(zip) as zip_code",
  "max(latitude) as lat",
  "max(longitude) as lon",
  "max(inspectiondate) as latest",
  "count(*) as violation_count",
].join(",");

/**
 * HPD violation totals per building for a SoQL filter: bin, house, street, zip_code, lat, lon, latest,
 * violation_count and open_count. Open counts come from a second query, because a sum(case(...))
 * aggregate makes Socrata answer 503. If only that query fails, open counts are "0".
 */
export async function buildingsWhere(where: string, extra: Record<string, string>): Promise<Record<string, string>[]> {
  const [rows, openRows] = await Promise.all([
    soda("wvxf-dwi5", { $select: GROUPED_FIELDS, $where: where, $group: "bin", ...extra }),
    soda("wvxf-dwi5", {
      $select: "bin,count(*) as open_count",
      $where: `(${where}) AND violationstatus='Open'`,
      $group: "bin",
      $limit: "5000",
    }).catch(() => [] as Record<string, string>[]),
  ]);
  const open = new Map(openRows.map((row) => [row.bin, row.open_count]));
  return rows.map((row) => ({ ...row, open_count: open.get(row.bin) ?? "0" }));
}
