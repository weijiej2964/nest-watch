import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const bin = request.nextUrl.searchParams.get("bin");

  if (!bin || !/^\d{7}$/.test(bin)) {
    return NextResponse.json(
      { error: "A valid 7-digit BIN is required." },
      { status: 400 },
    );
  }

  const nycUrl = new URL(
    "https://data.cityofnewyork.us/resource/hex3-52q6.json",
  );

  nycUrl.searchParams.set(
    "$select",
    [
      "bin",
      "boro",
      "house_number",
      "street",
      "issue_date",
      "violation_type_code",
      "violation_type",
      "violation_number",
      "violation_category",
      "description",
      "disposition_date",
      "disposition_comments",
      "ecb_number",
    ].join(","),
  );

  nycUrl.searchParams.set("$where", `bin='${bin}'`);
  nycUrl.searchParams.set("$order", "issue_date DESC");
  nycUrl.searchParams.set("$limit", "50");

  try {
    const response = await fetch(nycUrl, { cache: "no-store" });

    if (!response.ok) {
      throw new Error("NYC Open Data did not respond successfully.");
    }

    const violations = await response.json();

    return NextResponse.json(violations);
  } catch {
    return NextResponse.json(
      { error: "Could not load violations right now." },
      { status: 500 },
    );
  }
}
