"use server";

import { getAgencyResult, isAgency, type AgencyResult } from "@/lib/areaStats";

/**
 * Loads one dashboard tab (HPD, 311 or DOB) for a zip. The dashboard calls this when a tab is opened.
 * It is a Server Action, so there is no API route file to place: Next.js creates the endpoint itself.
 * Server Actions can be called by anyone, so the inputs are checked here.
 */
export async function loadAreaAgency(zip: string, agency: string): Promise<AgencyResult> {
  if (!/^\d{5}$/.test(zip)) throw new Error("Invalid ZIP code.");
  if (!isAgency(agency)) throw new Error("Unknown agency.");
  return getAgencyResult(zip, agency);
}