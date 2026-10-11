import { NextRequest, NextResponse } from "next/server";
import { verifyZip } from "@/lib/verify-zip";

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("zip");

  if (!query) {
    return NextResponse.json({ error: "Missing input" }, { status: 400 });
  }

  try {
    const result = await verifyZip(query);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: "NYC Open Data API failed" },
      { status: 500 },
    );
  }
}
