"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import CityBackdrop from "@/components/CityBackdrop";
import AreaSearch from "@/components/AreaSearch";
import AreaLeaderboard, {
  AREA_DETAIL_PATH,
  BreakdownLegend,
  type LeaderboardRow,
} from "@/components/AreaLeaderboard";

type Source = "overall" | "hpd" | "dob" | "311";
type Metric = "rate" | "count";

type MetricBoards = {
  fewest: LeaderboardRow[];
  most: LeaderboardRow[];
};

// One document from /api/leaderboards (one per tab).
// Fields are optional so an old-format document can't crash the page.
type BoardDoc = {
  rate?: MetricBoards;
  count?: MetricBoards;
  improved?: LeaderboardRow[];
  updatedAt: string | null;
};

type LeaderboardData = Partial<Record<Source, BoardDoc>>;

// `noun` is used in the subtitles so the wording fits the data.
// 311 is complaints from residents, and the DOB data is complaints too.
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
    hint: "Complaints about buildings and construction made to DOB.",
    noun: "DOB complaints",
  },
  {
    id: "311",
    label: "311",
    hint: "Complaints from residents. These are reports, not confirmed violations.",
    noun: "311 complaints",
  },
];

const METRICS: { id: Metric; label: string }[] = [
  { id: "rate", label: "Per 1,000 homes" },
  { id: "count", label: "Total count" },
];

function formatUpdated(iso: string | null | undefined) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function LeaderboardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="rounded-2xl border border-white/10 bg-white/[0.03] p-6"
    >
      <div className="h-4 w-32 animate-pulse rounded bg-white/10" />
      <div className="mt-2 h-3 w-24 animate-pulse rounded bg-white/5" />
      <div className="mt-5 space-y-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="h-6 w-6 animate-pulse rounded-full bg-white/10" />
            <div className="h-4 flex-1 animate-pulse rounded bg-white/5" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AreaStatsPage() {
  const router = useRouter();

  const [invalidZip, setInvalidZip] = useState<boolean>(false);
  const [source, setSource] = useState<Source>("overall");
  const [metric, setMetric] = useState<Metric>("rate");

  const [data, setData] = useState<LeaderboardData | null>(null);
  const [loadError, setLoadError] = useState<boolean>(false);
  const [reloadKey, setReloadKey] = useState<number>(0);

  // Load the leaderboards once (and again if the person presses "Try again").
  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch("/api/zip-leaderboards", {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`Request failed with status ${response.status}`);
        }
        setData((await response.json()) as LeaderboardData);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setLoadError(true);
      }
    }

    load();
    return () => controller.abort();
  }, [reloadKey]);

  function retryLoad() {
    setLoadError(false);
    setReloadKey((key) => key + 1);
  }

  const loading = data === null && !loadError;
  const current = data?.[source];
  const currentSource = SOURCES.find((s) => s.id === source) ?? SOURCES[0];
  const updated = formatUpdated(current?.updatedAt);
  const per = metric === "rate" ? " per 1,000 homes" : "";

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
      const result = await response.json();
      if (result === true) {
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
        <div className="relative z-10 mx-auto flex h-full max-w-2xl flex-col items-center justify-center px-6 text-center mt-30">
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
          {updated && (
            <span className="text-white/30"> Updated {updated}.</span>
          )}
        </p>

        <div className="mb-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 sm:justify-start">
          <div
            role="group"
            aria-label="Rank by"
            className="flex items-center gap-2"
          >
            <span className="text-xs text-white/40">Rank by</span>
            {METRICS.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={metric === m.id}
                onClick={() => setMetric(m.id)}
                className={`rounded-full border px-3 py-1 text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                  metric === m.id
                    ? "border-white/30 bg-white/10 text-white"
                    : "border-white/10 text-white/50 hover:text-white/80"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {source === "overall" && !loadError && <BreakdownLegend />}
        </div>

        {loading && (
          <div
            className="mt-2 grid grid-cols-1 gap-6 lg:grid-cols-3"
            role="status"
            aria-label="Loading leaderboards"
          >
            <LeaderboardSkeleton />
            <LeaderboardSkeleton />
            <LeaderboardSkeleton />
          </div>
        )}

        {loadError && (
          <div className="mt-2 rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
            <p className="text-sm text-white/70">
              We couldn&apos;t load the leaderboards right now.
            </p>
            <button
              type="button"
              onClick={retryLoad}
              className="mt-4 rounded-full border border-white/20 px-4 py-1.5 text-sm text-white/80 transition-colors hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              Try again
            </button>
          </div>
        )}

        {data && (
          <>
            <div className="mt-2 grid grid-cols-1 gap-6 lg:grid-cols-3">
              <AreaLeaderboard
                title="Cleanest areas"
                subtitle={`Fewest open ${currentSource.noun}${per}`}
                rows={current?.[metric]?.fewest ?? []}
              />
              <AreaLeaderboard
                title="Highest risk"
                subtitle={`Most open ${currentSource.noun}${per}`}
                rows={current?.[metric]?.most ?? []}
              />
              <AreaLeaderboard
                title="Most improved"
                subtitle={`Largest year-over-year drop in ${currentSource.noun}`}
                rows={current?.improved ?? []}
              />
            </div>

            <p className="mt-6 max-w-3xl text-center text-xs leading-relaxed text-white/30 sm:text-left">
              {metric === "rate"
                ? "Homes are residential units from city tax records. Zips with very few homes are left out. HPD only covers rental buildings, so zips with mostly condos and co-ops can look cleaner than they are. "
                : "Total counts favor small zips, since bigger zips have more buildings. "}
              Most improved compares each zip with itself, so it is the same
              either way.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
