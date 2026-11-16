import { NextRequest, NextResponse } from "next/server";

type HpdRecord = {
  bin?: string;
  housenumber?: string;
  lowhousenumber?: string;
  streetname?: string;
  zip?: string;
  violationid?: string;
  violationstatus?: string;
  inspectiondate?: string;
};

type NearbyBuilding = {
  bin: string;
  address: string;
  zip: string | null;
  violations: number;
  openViolations: number;
  latestViolation: string | null;
  relation: "same street" | "nearby in ZIP";
};

function normalizeStreet(value: string) {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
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

function formatDate(value?: string) {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : value.slice(0, 10);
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
  const zip = address.match(/\b(\d{5})\b(?:[^\d]*$|$)/)?.[1];

  const url = new URL("https://data.cityofnewyork.us/resource/wvxf-dwi5.json");
  url.searchParams.set(
    "$select",
    "bin,housenumber,lowhousenumber,streetname,zip,violationid,violationstatus,inspectiondate",
  );
  url.searchParams.set(
    "$where",
    zip ? `zip='${zip}'` : targetStreet ? `upper(streetname)='${targetStreet}'` : `bin!='${bin}'`,
  );
  url.searchParams.set("$order", "inspectiondate DESC");
  url.searchParams.set("$limit", "5000");

  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error("NYC Open Data did not respond successfully.");
    const records = (await response.json()) as HpdRecord[];
    const grouped = new Map<string, { record: HpdRecord; ids: Set<string>; open: number; latest: string | null }>();

    for (const record of records) {
      const candidateBin = record.bin?.trim();
      if (!candidateBin || candidateBin === bin) continue;
      const existing = grouped.get(candidateBin);
      const date = formatDate(record.inspectiondate);
      if (existing) {
        if (record.violationid) existing.ids.add(record.violationid);
        if (record.violationstatus?.toLowerCase() === "open") existing.open += 1;
        if (date && (!existing.latest || date > existing.latest)) existing.latest = date;
      } else {
        grouped.set(candidateBin, {
          record,
          ids: new Set(record.violationid ? [record.violationid] : []),
          open: record.violationstatus?.toLowerCase() === "open" ? 1 : 0,
          latest: date,
        });
      }
    }

    const results: NearbyBuilding[] = [...grouped.entries()]
      .map(([candidateBin, item]) => {
        const number = numericHouseNumber(item.record.housenumber ?? item.record.lowhousenumber);
        const sameStreet = Boolean(targetStreet && normalizeStreet(item.record.streetname ?? "") === targetStreet);
        const distance = sameStreet && targetNumber !== null && number !== null ? Math.abs(number - targetNumber) : 100000;
        return {
          bin: candidateBin,
          address: [item.record.housenumber ?? item.record.lowhousenumber, item.record.streetname].filter(Boolean).join(" ") || `BIN ${candidateBin}`,
          zip: item.record.zip?.trim() || zip || null,
          violations: item.ids.size || 1,
          openViolations: item.open,
          latestViolation: item.latest,
          relation: sameStreet ? ("same street" as const) : ("nearby in ZIP" as const),
          distance,
        };
      })
      .sort((a, b) => a.distance - b.distance || b.openViolations - a.openViolations || b.violations - a.violations)
      .slice(0, 6);

    return NextResponse.json({ buildings: results, source: "NYC HPD Open Data" });
  } catch {
    return NextResponse.json({ error: "Could not load nearby buildings right now." }, { status: 500 });
  }
}
