import Link from "next/link";

type TrendDirection = "up" | "down" | "flat";

export const AREA_DETAIL_PATH = "/area";

export type Breakdown = {
  hpd: number;
  dob: number;
  c311: number;
};

export type LeaderboardRow = {
  rank: number;
  zip: string;
  name: string;
  value: string;
  detail?: string;
  trend?: TrendDirection;
  breakdown?: Breakdown;
};

const SOURCE_COLORS = {
  hpd: "bg-sky-400/70",
  dob: "bg-amber-400/70",
  c311: "bg-violet-400/70",
} as const;

function TrendIcon({ trend }: { trend?: TrendDirection }) {
  if (trend === "down") {
    return <span className="text-xs text-emerald-400">↓</span>;
  }
  if (trend === "up") {
    return <span className="text-xs text-rose-400">↑</span>;
  }
  return <span className="text-xs text-white/25">–</span>;
}

function BreakdownBar({ breakdown }: { breakdown: Breakdown }) {
  const total = breakdown.hpd + breakdown.dob + breakdown.c311;
  if (total === 0) return null;

  const pct = (n: number) => `${(n / total) * 100}%`;
  const label = `HPD ${breakdown.hpd}, DOB ${breakdown.dob}, 311 ${breakdown.c311}`;

  return (
    <div
      role="img"
      aria-label={label}
      title={label}
      className="mt-2 flex h-1 w-full overflow-hidden rounded-full bg-white/5"
    >
      <div
        className={SOURCE_COLORS.hpd}
        style={{ width: pct(breakdown.hpd) }}
      />
      <div
        className={SOURCE_COLORS.dob}
        style={{ width: pct(breakdown.dob) }}
      />
      <div
        className={SOURCE_COLORS.c311}
        style={{ width: pct(breakdown.c311) }}
      />
    </div>
  );
}

// Shows what the colors in the breakdown bar mean. Render it once above the
// leaderboards when the bars are visible.
export function BreakdownLegend() {
  const items = [
    { label: "HPD", color: SOURCE_COLORS.hpd },
    { label: "DOB", color: SOURCE_COLORS.dob },
    { label: "311", color: SOURCE_COLORS.c311 },
  ];

  return (
    <ul className="flex flex-wrap items-center gap-4 text-xs text-white/50">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span className={`h-2 w-2 rounded-full ${item.color}`} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

export default function Leaderboard({
  title,
  subtitle,
  rows,
}: {
  title: string;
  subtitle: string;
  rows: LeaderboardRow[];
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm">
      <h3 className="text-[15px] font-medium text-white">{title}</h3>
      <p className="mt-1 text-xs text-white/40">{subtitle}</p>

      {rows.length === 0 ? (
        <p className="mt-5 text-sm text-white/40">
          No zip codes to show for this list yet.
        </p>
      ) : (
        <ul className="mt-5 divide-y divide-white/[0.06]">
          {rows.map((row) => (
            <li key={row.zip}>
              <Link
                href={`${AREA_DETAIL_PATH}/${row.zip}`}
                className="block py-3 transition-colors hover:text-white"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/10 text-[11px] text-white/50">
                      {row.rank}
                    </span>
                    <div className="flex flex-col">
                      <span className="text-sm text-white/80">{row.zip}</span>
                      <span className="text-xs text-white/35">{row.name}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="flex flex-col items-end">
                      <span className="text-sm text-white/70">{row.value}</span>
                      {row.detail && (
                        <span className="text-xs text-white/35">
                          {row.detail}
                        </span>
                      )}
                    </div>
                    <TrendIcon trend={row.trend} />
                  </div>
                </div>

                {row.breakdown && <BreakdownBar breakdown={row.breakdown} />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
