"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import CityBackdrop from "@/components/CityBackdrop";
import AreaSearch from "@/components/AreaSearch";
import AreaLeaderboard, {
  AREA_DETAIL_PATH,
  BreakdownLegend,
  type LeaderboardRow,
} from "@/components/AreaLeaderboard";

type Source = "overall" | "hpd" | "dob" | "311";

type Boards = {
  fewest: LeaderboardRow[];
  most: LeaderboardRow[];
  improved: LeaderboardRow[];
};

// `noun` is used in the subtitles so the wording fits the data.
// 311 is complaints from residents, not violations.
const SOURCES: { id: Source; label: string; hint: string; noun: string }[] = [
  {
    id: "overall",
    label: "Overall",
    hint: "All three sources together. A zip's overall rank is the average of its rank in HPD, DOB, and 311.",
    noun: "violations and complaints",
  },
  {
    id: "hpd",
    label: "HPD",
    hint: "Housing maintenance violations, like no heat, mold, or pests.",
    noun: "HPD violations",
  },
  {
    id: "dob",
    label: "DOB",
    hint: "Building and construction violations, like illegal work or unsafe structures.",
    noun: "DOB violations",
  },
  {
    id: "311",
    label: "311",
    hint: "Complaints from residents. These are reports, not confirmed violations.",
    noun: "311 complaints",
  },
];

// Placeholder data until this comes from Firestore / getAreaStats.
// Overall rows include a breakdown; the single-source tabs don't need one.
const leaderboards: Record<Source, Boards> = {
  overall: {
    fewest: [
      {
        rank: 1,
        zip: "10282",
        name: "Battery Park City",
        value: "3 open",
        trend: "down",
        breakdown: { hpd: 1, dob: 1, c311: 1 },
      },
      {
        rank: 2,
        zip: "11201",
        name: "Brooklyn Heights",
        value: "5 open",
        trend: "down",
        breakdown: { hpd: 2, dob: 1, c311: 2 },
      },
      {
        rank: 3,
        zip: "10069",
        name: "Lincoln Square",
        value: "6 open",
        trend: "flat",
        breakdown: { hpd: 2, dob: 1, c311: 3 },
      },
      {
        rank: 4,
        zip: "11375",
        name: "Forest Hills",
        value: "7 open",
        trend: "down",
        breakdown: { hpd: 3, dob: 1, c311: 3 },
      },
      {
        rank: 5,
        zip: "10307",
        name: "Tottenville",
        value: "8 open",
        trend: "flat",
        breakdown: { hpd: 3, dob: 2, c311: 3 },
      },
    ],
    most: [
      {
        rank: 1,
        zip: "10456",
        name: "Morrisania",
        value: "412 open",
        trend: "up",
        breakdown: { hpd: 170, dob: 62, c311: 180 },
      },
      {
        rank: 2,
        zip: "11212",
        name: "Brownsville",
        value: "389 open",
        trend: "up",
        breakdown: { hpd: 150, dob: 59, c311: 180 },
      },
      {
        rank: 3,
        zip: "10029",
        name: "East Harlem",
        value: "351 open",
        trend: "flat",
        breakdown: { hpd: 140, dob: 51, c311: 160 },
      },
      {
        rank: 4,
        zip: "10468",
        name: "Fordham",
        value: "334 open",
        trend: "up",
        breakdown: { hpd: 130, dob: 44, c311: 160 },
      },
      {
        rank: 5,
        zip: "11233",
        name: "Bedford-Stuyvesant",
        value: "310 open",
        trend: "down",
        breakdown: { hpd: 120, dob: 40, c311: 150 },
      },
    ],
    improved: [
      {
        rank: 1,
        zip: "11206",
        name: "Williamsburg",
        value: "−42% YoY",
        trend: "down",
        breakdown: { hpd: 40, dob: 30, c311: 50 },
      },
      {
        rank: 2,
        zip: "10031",
        name: "Hamilton Heights",
        value: "−35% YoY",
        trend: "down",
        breakdown: { hpd: 60, dob: 20, c311: 70 },
      },
      {
        rank: 3,
        zip: "11372",
        name: "Jackson Heights",
        value: "−28% YoY",
        trend: "down",
        breakdown: { hpd: 55, dob: 25, c311: 60 },
      },
      {
        rank: 4,
        zip: "10453",
        name: "Mount Eden",
        value: "−24% YoY",
        trend: "down",
        breakdown: { hpd: 80, dob: 20, c311: 90 },
      },
      {
        rank: 5,
        zip: "11418",
        name: "Kew Gardens",
        value: "−19% YoY",
        trend: "down",
        breakdown: { hpd: 35, dob: 15, c311: 40 },
      },
    ],
  },

  hpd: {
    fewest: [
      {
        rank: 1,
        zip: "10282",
        name: "Battery Park City",
        value: "1 violation",
        trend: "down",
      },
      {
        rank: 2,
        zip: "11201",
        name: "Brooklyn Heights",
        value: "2 violations",
        trend: "down",
      },
      {
        rank: 3,
        zip: "10069",
        name: "Lincoln Square",
        value: "2 violations",
        trend: "flat",
      },
      {
        rank: 4,
        zip: "11375",
        name: "Forest Hills",
        value: "3 violations",
        trend: "down",
      },
      {
        rank: 5,
        zip: "10307",
        name: "Tottenville",
        value: "3 violations",
        trend: "flat",
      },
    ],
    most: [
      {
        rank: 1,
        zip: "10456",
        name: "Morrisania",
        value: "170 violations",
        trend: "up",
      },
      {
        rank: 2,
        zip: "11212",
        name: "Brownsville",
        value: "150 violations",
        trend: "up",
      },
      {
        rank: 3,
        zip: "10029",
        name: "East Harlem",
        value: "140 violations",
        trend: "flat",
      },
      {
        rank: 4,
        zip: "10468",
        name: "Fordham",
        value: "130 violations",
        trend: "up",
      },
      {
        rank: 5,
        zip: "11233",
        name: "Bedford-Stuyvesant",
        value: "120 violations",
        trend: "down",
      },
    ],
    improved: [
      {
        rank: 1,
        zip: "11206",
        name: "Williamsburg",
        value: "−45% YoY",
        trend: "down",
      },
      {
        rank: 2,
        zip: "10031",
        name: "Hamilton Heights",
        value: "−38% YoY",
        trend: "down",
      },
      {
        rank: 3,
        zip: "10453",
        name: "Mount Eden",
        value: "−30% YoY",
        trend: "down",
      },
      {
        rank: 4,
        zip: "11372",
        name: "Jackson Heights",
        value: "−26% YoY",
        trend: "down",
      },
      {
        rank: 5,
        zip: "11418",
        name: "Kew Gardens",
        value: "−21% YoY",
        trend: "down",
      },
    ],
  },

  dob: {
    fewest: [
      {
        rank: 1,
        zip: "10282",
        name: "Battery Park City",
        value: "1 violation",
        trend: "flat",
      },
      {
        rank: 2,
        zip: "11201",
        name: "Brooklyn Heights",
        value: "1 violation",
        trend: "down",
      },
      {
        rank: 3,
        zip: "10069",
        name: "Lincoln Square",
        value: "1 violation",
        trend: "flat",
      },
      {
        rank: 4,
        zip: "11375",
        name: "Forest Hills",
        value: "1 violation",
        trend: "down",
      },
      {
        rank: 5,
        zip: "10307",
        name: "Tottenville",
        value: "2 violations",
        trend: "flat",
      },
    ],
    most: [
      {
        rank: 1,
        zip: "10456",
        name: "Morrisania",
        value: "62 violations",
        trend: "up",
      },
      {
        rank: 2,
        zip: "11212",
        name: "Brownsville",
        value: "59 violations",
        trend: "up",
      },
      {
        rank: 3,
        zip: "10029",
        name: "East Harlem",
        value: "51 violations",
        trend: "flat",
      },
      {
        rank: 4,
        zip: "10468",
        name: "Fordham",
        value: "44 violations",
        trend: "up",
      },
      {
        rank: 5,
        zip: "11233",
        name: "Bedford-Stuyvesant",
        value: "40 violations",
        trend: "down",
      },
    ],
    improved: [
      {
        rank: 1,
        zip: "11206",
        name: "Williamsburg",
        value: "−40% YoY",
        trend: "down",
      },
      {
        rank: 2,
        zip: "10031",
        name: "Hamilton Heights",
        value: "−33% YoY",
        trend: "down",
      },
      {
        rank: 3,
        zip: "11372",
        name: "Jackson Heights",
        value: "−29% YoY",
        trend: "down",
      },
      {
        rank: 4,
        zip: "10453",
        name: "Mount Eden",
        value: "−22% YoY",
        trend: "down",
      },
      {
        rank: 5,
        zip: "11418",
        name: "Kew Gardens",
        value: "−18% YoY",
        trend: "down",
      },
    ],
  },

  "311": {
    fewest: [
      {
        rank: 1,
        zip: "10282",
        name: "Battery Park City",
        value: "1 complaint",
        trend: "down",
      },
      {
        rank: 2,
        zip: "11201",
        name: "Brooklyn Heights",
        value: "2 complaints",
        trend: "down",
      },
      {
        rank: 3,
        zip: "10069",
        name: "Lincoln Square",
        value: "3 complaints",
        trend: "flat",
      },
      {
        rank: 4,
        zip: "11375",
        name: "Forest Hills",
        value: "3 complaints",
        trend: "down",
      },
      {
        rank: 5,
        zip: "10307",
        name: "Tottenville",
        value: "3 complaints",
        trend: "flat",
      },
    ],
    most: [
      {
        rank: 1,
        zip: "10456",
        name: "Morrisania",
        value: "180 complaints",
        trend: "up",
      },
      {
        rank: 2,
        zip: "11212",
        name: "Brownsville",
        value: "180 complaints",
        trend: "up",
      },
      {
        rank: 3,
        zip: "10029",
        name: "East Harlem",
        value: "160 complaints",
        trend: "flat",
      },
      {
        rank: 4,
        zip: "10468",
        name: "Fordham",
        value: "160 complaints",
        trend: "up",
      },
      {
        rank: 5,
        zip: "11233",
        name: "Bedford-Stuyvesant",
        value: "150 complaints",
        trend: "down",
      },
    ],
    improved: [
      {
        rank: 1,
        zip: "11206",
        name: "Williamsburg",
        value: "−44% YoY",
        trend: "down",
      },
      {
        rank: 2,
        zip: "10031",
        name: "Hamilton Heights",
        value: "−36% YoY",
        trend: "down",
      },
      {
        rank: 3,
        zip: "11372",
        name: "Jackson Heights",
        value: "−27% YoY",
        trend: "down",
      },
      {
        rank: 4,
        zip: "10453",
        name: "Mount Eden",
        value: "−25% YoY",
        trend: "down",
      },
      {
        rank: 5,
        zip: "11418",
        name: "Kew Gardens",
        value: "−17% YoY",
        trend: "down",
      },
    ],
  },
};

export default function AreaStatsPage() {
  const router = useRouter();

  const [invalidZip, setInvalidZip] = useState<boolean>(false);
  const [source, setSource] = useState<Source>("overall");

  const current = leaderboards[source];
  const currentSource = SOURCES.find((s) => s.id === source) ?? SOURCES[0];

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
        router.push(`${AREA_DETAIL_PATH}/${zip}`);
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
        <div className="mb-8 text-center sm:text-left">
          <h2 className="text-2xl font-light text-white">Leaderboards</h2>
          <p className="mt-1 text-sm text-white/40">
            Ranked across NYC zip codes with open violation data.
          </p>
        </div>

        <div
          role="group"
          aria-label="Data source"
          className="mb-3 flex flex-wrap justify-center gap-2 sm:justify-start"
        >
          {SOURCES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={source === s.id}
              onClick={() => setSource(s.id)}
              className={`rounded-full border px-4 py-1.5 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                source === s.id
                  ? "border-white/30 bg-white/10 text-white"
                  : "border-white/10 text-white/50 hover:text-white/80"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <p className="mb-4 max-w-2xl text-center text-xs leading-relaxed text-white/40 sm:text-left">
          {currentSource.hint}
        </p>

        {source === "overall" && (
          <div className="mb-6 flex justify-center sm:justify-start">
            <BreakdownLegend />
          </div>
        )}

        <div className="mt-2 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <AreaLeaderboard
            title="Cleanest areas"
            subtitle={`Fewest open ${currentSource.noun}`}
            rows={current.fewest}
          />
          <AreaLeaderboard
            title="Highest risk"
            subtitle={`Most open ${currentSource.noun}`}
            rows={current.most}
          />
          <AreaLeaderboard
            title="Most improved"
            subtitle={`Largest year-over-year drop in ${currentSource.noun}`}
            rows={current.improved}
          />
        </div>
      </div>
    </main>
  );
}
