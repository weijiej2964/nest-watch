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
    return NextResponse.json({
      bbl: response.address.bbl,
      bin: response.address.buildingIdentificationNumber,
    });
  } catch (err) {
    console.log(err);
    return NextResponse.json(
      { error: "Geoclient Address API failed" },
      { status: 500 },
    );
  }
}
