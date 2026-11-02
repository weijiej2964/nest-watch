import { NextRequest, NextResponse } from "next/server";
import { getDataWithAddress } from "@/lib/geoclient";

export async function GET(req: NextRequest) {
  const houseNumber = req.nextUrl.searchParams.get("houseNumber")?.trim();
  const street = req.nextUrl.searchParams.get("street")?.trim();
  const zip = req.nextUrl.searchParams.get("zip")?.trim();

  if (!houseNumber || !street || !zip) {
    return NextResponse.json({ error: "Missing input" }, { status: 400 });
  }

  try {
    const response = await getDataWithAddress(houseNumber, street, zip);
    const address = response?.address;

    if (!address?.buildingIdentificationNumber) {
      console.error("Geoclient returned no building identification number", response);
      return NextResponse.json(
        { error: "NYC could not identify a building at that address." },
        { status: 404 },
      );
    }

    return NextResponse.json({
      bbl: address.bbl ?? null,
      bin: address.buildingIdentificationNumber,
    });
  } catch (err) {
    console.error("Geoclient request failed:", err);
    return NextResponse.json(
      { error: "The NYC address service is unavailable. Please try again later." },
      { status: 502 },
    );
  }
}
