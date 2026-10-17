import { getLast12MonthLabels, getBoroughFromZip } from "@/lib/areaStatsHelper";
import { getHPDZipData } from "@/lib/hpd";
import type { AreaStats } from "@/types/areaTypes";

export async function getAreaStats(zip: string): Promise<AreaStats> {
  const hpd = await getHPDZipData(zip);
  return {
    zip,
    borough: getBoroughFromZip(zip),
    months: getLast12MonthLabels(),
    hpd,
    dob: {
      total: 356,
      open: 74,
      breakdown: [
        { label: "Construction", value: 140 },
        { label: "Illegal conversion", value: 82 },
        { label: "Work without permit", value: 71 },
        { label: "Other", value: 63 },
      ],
      monthly: [24, 31, 28, 25, 30, 33, 29, 27, 35, 32, 26, 36],
      recent: [
        {
          id: "d1",
          date: "Oct 10, 2026",
          title: "Work without a permit",
          address: "150 Smith St",
          open: true,
        },
        {
          id: "d2",
          date: "Oct 5, 2026",
          title: "Construction noise after hours",
          address: "9 Bergen St",
          open: false,
        },
        {
          id: "d3",
          date: "Sep 29, 2026",
          title: "Illegal apartment conversion",
          address: "301 Clinton St",
          open: true,
        },
      ],
    },
    complaints311: {
      total: 5402,
      open: 418,
      breakdown: [
        { label: "Noise", value: 1920 },
        { label: "Heat / hot water", value: 1144 },
        { label: "Illegal parking", value: 880 },
        { label: "Rodents", value: 512 },
        { label: "Street condition", value: 390 },
      ],
      monthly: [380, 410, 520, 540, 470, 430, 440, 460, 480, 450, 420, 402],
      recent: [
        {
          id: "c1",
          date: "Oct 11, 2026",
          title: "Loud music / party",
          address: "55 Atlantic Ave",
          open: true,
        },
        {
          id: "c2",
          date: "Oct 11, 2026",
          title: "Rodent sighting",
          address: "210 Columbia St",
          open: true,
        },
        {
          id: "c3",
          date: "Oct 8, 2026",
          title: "Pothole",
          address: "Court St & Warren St",
          open: false,
        },
      ],
    },
  };
}
