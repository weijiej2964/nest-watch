import { getLast12MonthLabels, getBoroughFromZip } from "@/lib/areaStatsHelper";
import { getHPDZipData } from "@/lib/hpd";
import { getDOBZipData } from "@/lib/dob";
import { get311ZipData } from "@/lib/311";
import type { AreaStats } from "@/types/areaTypes";

export async function getAreaStats(zip: string): Promise<AreaStats> {
  const hpd = await getHPDZipData(zip);
  const dob = await getDOBZipData(zip);
  const complaints311 = await get311ZipData(zip);
  return {
    zip,
    borough: getBoroughFromZip(zip),
    months: getLast12MonthLabels(),
    hpd,
    dob,
    complaints311,
  };
}
