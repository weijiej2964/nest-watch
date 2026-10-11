import Link from "next/link";

type TrendDirection = "up" | "down" | "flat";

export type LeaderboardRow = {
  rank: number;
  zip: string;
  name: string;
  value: string;
  trend?: TrendDirection;
};

function TrendIcon({ trend }: { trend?: TrendDirection }) {
  if (trend === "down") {
    return <span className="text-xs text-emerald-400">↓</span>;
  }
  if (trend === "up") {
    return <span className="text-xs text-rose-400">↑</span>;
  }
  return <span className="text-xs text-white/25">–</span>;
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

      <ul className="mt-5 divide-y divide-white/[0.06]">
        {rows.map((row) => (
          <li key={row.zip}>
            <Link
              href={`/area-stats/${row.zip}`}
              className="flex items-center justify-between py-3 transition-colors hover:text-white"
            >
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
                <span className="text-sm text-white/70">{row.value}</span>
                <TrendIcon trend={row.trend} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
