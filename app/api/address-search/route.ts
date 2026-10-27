import { NextRequest, NextResponse } from "next/server";
import { getSearchSuggestions } from "@/lib/geoclient";
import type { PhotonSuggestion } from "@/types/photon";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim();
  if (!q) return NextResponse.json({ suggestions: [] });

  const data = await getSearchSuggestions(q);

  const suggestions = (data.results ?? [])
    .slice(0, 3)
    .map((r: any): PhotonSuggestion => {
      const a = r.response ?? {};
      return {
        properties: {
          housenumber: a.houseNumber,
          street: a.streetName1In,
          city: "New York",
          postcode: a.zipCode,
        },
        geometry: {
          coordinates: [a.latitude, a.longtitude],
        },
      };
    });

  return NextResponse.json({ suggestions });
}
