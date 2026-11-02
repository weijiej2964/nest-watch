"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import CityBackdrop from "@/components/CityBackdrop";
import AreaSearch from "@/components/AreaSearch";
import AreaLeaderboard from "@/components/AreaLeaderboard";

const fewestViolations = [
  {
    rank: 1,
    zip: "10282",
    name: "Battery Park City",
    value: "3 violations",
    trend: "down" as const,
  },
  {
    rank: 2,
    zip: "11201",
    name: "Brooklyn Heights",
    value: "5 violations",
    trend: "down" as const,
  },
  {
    rank: 3,
    zip: "10069",
    name: "Lincoln Square",
    value: "6 violations",
    trend: "flat" as const,
  },
  {
    rank: 4,
    zip: "11375",
    name: "Forest Hills",
    value: "7 violations",
    trend: "down" as const,
  },
  {
    rank: 5,
    zip: "10307",
    name: "Tottenville",
    value: "8 violations",
    trend: "flat" as const,
  },
];

const mostViolations = [
  {
    rank: 1,
    zip: "10456",
    name: "Morrisania",
    value: "412 violations",
    trend: "up" as const,
  },
  {
    rank: 2,
    zip: "11212",
    name: "Brownsville",
    value: "389 violations",
    trend: "up" as const,
  },
  {
    rank: 3,
    zip: "10029",
    name: "East Harlem",
    value: "351 violations",
    trend: "flat" as const,
  },
  {
    rank: 4,
    zip: "10468",
    name: "Fordham",
    value: "334 violations",
    trend: "up" as const,
  },
  {
    rank: 5,
    zip: "11233",
    name: "Bedford-Stuyvesant",
    value: "310 violations",
    trend: "down" as const,
  },
];

const mostImproved = [
  {
    rank: 1,
    zip: "11206",
    name: "Williamsburg",
    value: "−42% YoY",
    trend: "down" as const,
  },
  {
    rank: 2,
    zip: "10031",
    name: "Hamilton Heights",
    value: "−35% YoY",
    trend: "down" as const,
  },
  {
    rank: 3,
    zip: "11372",
    name: "Jackson Heights",
    value: "−28% YoY",
    trend: "down" as const,
  },
  {
    rank: 4,
    zip: "10453",
    name: "Mount Eden",
    value: "−24% YoY",
    trend: "down" as const,
  },
  {
    rank: 5,
    zip: "11418",
    name: "Kew Gardens",
    value: "−19% YoY",
    trend: "down" as const,
  },
];

export default function AreaStatsPage() {
  const router = useRouter();

  const [invalidZip, setInvalidZip] = useState<boolean>(false);

  async function onSearchArea(zip: string) {
    setInvalidZip(false);
    try {
      const response = await fetch(
        `/api/verify-zip?zip=${encodeURIComponent(zip)}`,
      );
      if (!response.ok) {
        setInvalidZip(true);
        return;
      }
      const data = await response.json();
      if (data === true) {
        router.push(`/area/${zip}`);
      } else {
        setInvalidZip(true);
      }
    } catch {
      setInvalidZip(true);
    }
  }

  return (
    <main className="min-h-screen bg-[#060608]">
      <div className="relative h-[70vh] min-h-[420px] overflow-hidden">
        <CityBackdrop />
        <div className="relative z-10 mx-auto flex h-full max-w-2xl flex-col items-center justify-center px-6 text-center">
          <p className="text-xs font-medium tracking-wide text-white/50">
            Area statistics
          </p>
          <h1 className="mt-5 text-5xl font-light leading-[1.1] text-white sm:text-6xl">
            Know your
            <br />
            <span className="italic text-white/60">neighborhood.</span>
          </h1>
          <p className="mt-6 max-w-md text-[15px] leading-relaxed text-white/50">
            Search a zip code or neighborhood to see violation trends, rankings,
            and how it compares across the city.
          </p>

          <div className="mt-10 w-full max-w-md">
            <AreaSearch onSearch={onSearchArea} invalidZip={invalidZip} />
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-6 py-16">
        <div className="mb-10 text-center sm:text-left">
          <h2 className="text-2xl font-light text-white">Leaderboards</h2>
          <p className="mt-1 text-sm text-white/40">
            Ranked across NYC zip codes with open violation data.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <AreaLeaderboard
            title="Cleanest areas"
            subtitle="Fewest open violations"
            rows={fewestViolations}
          />
          <AreaLeaderboard
            title="Highest risk"
            subtitle="Most open violations"
            rows={mostViolations}
          />
          <AreaLeaderboard
            title="Most improved"
            subtitle="Largest year-over-year drop"
            rows={mostImproved}
          />
        </div>
      </div>
    </main>
  );
}
