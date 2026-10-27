import { getLast12MonthLabels, getBoroughFromZip } from "@/lib/areaStatsHelper";
import { getHPDZipData } from "@/lib/hpd";
import { getDOBZipData } from "@/lib/dob";
import { get311ZipData } from "@/lib/311";
import type { AreaStats } from "@/types/areaTypes";

import { adminDb } from "@/auth/firebase/admin";

const MAX_AGE_MS = 24 * 60 * 60 * 1000; // 1 day

export async function getAreaStats(zip: string): Promise<AreaStats> {
  const docRef = adminDb.collection("areaStats").doc(zip);

  const snap = await docRef.get();
  if (snap.exists) {
    const { data, updatedAt } = snap.data() as {
      data: AreaStats;
      updatedAt: number;
    };
    if (Date.now() - updatedAt < MAX_AGE_MS) {
      return data;
    }
  }

  const [hpd, dob, complaints311] = await Promise.all([
    getHPDZipData(zip),
    getDOBZipData(zip),
    get311ZipData(zip),
  ]);

  const stats: AreaStats = {
    zip,
    borough: getBoroughFromZip(zip),
    months: getLast12MonthLabels(),
    hpd,
    dob,
    complaints311,
  };

  await docRef.set({ data: stats, updatedAt: Date.now() });

  return stats;
}
