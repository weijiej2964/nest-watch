import { NextRequest, NextResponse } from "next/server";
import { search } from "@/lib/photon";
import type { PhotonSuggestion } from "@/types/photon";

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("q");

  if (!query) {
    return;
  }

  const response = await search(query);

  return NextResponse.json(response);
}
