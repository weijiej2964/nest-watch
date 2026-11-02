import { NextRequest, NextResponse } from "next/server";
import { verifyZip } from "@/lib/verify-zip";

export async function GET(request: NextRequest) {
  const zip = request.nextUrl.searchParams.get("zip") ?? "";

  try {
    return NextResponse.json(await verifyZip(zip)); // true or false
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "lookup failed" }, { status: 500 });
  }
}
