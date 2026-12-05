import { NextRequest, NextResponse } from "next/server";
import { getAgencyResult, getAreaStats, isAgency } from "@/lib/areaStats";

export const maxDuration = 60; // DOB / 311 can be slow on a cold cache (only applies on hosts that honor it, e.g. Vercel)

/**
 * GET /api/area?zip=10025                -> first tab only (HPD), same data the page loads up front
 * GET /api/area?zip=10025&agency=311     -> one tab: "hpd" | "311" | "dob"
 */
export async function GET(request: NextRequest) {
  const zip = request.nextUrl.searchParams.get("zip") ?? "";
  const agency = request.nextUrl.searchParams.get("agency");

  if (!/^\d{5}$/.test(zip)) return NextResponse.json({ error: "A valid 5-digit zip is required." }, { status: 400 });
  if (agency !== null && !isAgency(agency)) return NextResponse.json({ error: "Unknown agency." }, { status: 400 });

  try {
    const body = agency ? await getAgencyResult(zip, agency) : await getAreaStats(zip);
    return NextResponse.json(body);
  } catch (err) {
    console.error("area lookup failed:", err);
    return NextResponse.json({ error: "lookup failed" }, { status: 500 });
  }
}