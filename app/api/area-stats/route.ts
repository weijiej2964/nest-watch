import { NextRequest, NextResponse } from "next/server";
import { getAreaStats } from "@/lib/areaStats";

export async function GET(request: NextRequest) {
  const zip = request.nextUrl.searchParams.get("zip") ?? "";

  const response = await getAreaStats(zip);
  console.log(response);

  try {
    return NextResponse.json(response);
  } catch (err) {
    return NextResponse.json({ error: "lookup failed" }, { status: 500 });
  }
}
