import { NextRequest, NextResponse } from "next/server";
import { search } from "@/lib/photon";

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("q");

  if (!query) {
    return NextResponse.json({ error: "Missing input" }, { status: 400 });
  }

  try {
    const result = await search(query);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: "Photon Search API failed" },
      { status: 500 },
    );
  }

}
