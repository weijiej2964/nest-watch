import Link from "next/link";
import CityBackdrop from "@/components/CityBackdrop";
import StatCard from "@/components/StatCard";
import BarList from "@/components/BarList";
import TrendChart from "@/components/TrendChart";
import RecentTabs from "@/components/RecentTabs";
import { getAreaStats } from "@/lib/areaStats";

export default async function ZipDetailPage({
  params,
}: {
  params: Promise<{ zip: string }>;
}) {
  const { zip } = await params;
  const stats = await getAreaStats(zip);

  return (
    <main className="min-h-screen bg-[#060608]">
      <div className="relative h-[60vh] min-h-[300px] overflow-hidden">
        <CityBackdrop />
        <div className="relative z-10 mx-auto flex h-full max-w-6xl flex-col justify-end px-6 pb-10">
          <Link
            href="/area-stats"
            className="mb-6 text-xs text-white/40 transition-colors hover:text-white"
          >
            ← Back to area search
          </Link>
          <p className="text-xs font-medium tracking-wide text-white/50">
            Area statistics · {stats.borough}
          </p>
          <h1 className="mt-3 text-5xl font-light leading-[1.1] text-white sm:text-6xl">
            <span className="italic text-white/60">Zip</span> {stats.zip}
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-white/50">
            Housing violations and complaints for this neighborhood over the
            last 12 months.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <StatCard
            label="HPD violations"
            total={stats.hpd.total}
            open={stats.hpd.open}
          />
          <StatCard
            label="DOB complaints"
            total={stats.dob.total}
            open={stats.dob.open}
          />
          <StatCard
            label="311 complaints"
            total={stats.complaints311.total}
            open={stats.complaints311.open}
          />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm">
            <h2 className="text-[15px] font-medium text-white">
              HPD violations
            </h2>
            <p className="mt-1 text-xs text-white/40">
              By severity class (C is the most serious)
            </p>
            <div className="mt-5">
              <BarList
                items={stats.hpd.breakdown}
                tones={["bg-white/40", "bg-amber-400/70", "bg-rose-400/80"]}
              />
            </div>
            <div className="mt-6 border-t border-white/[0.06] pt-5">
              <TrendChart values={stats.hpd.monthly} months={stats.months} />
            </div>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm">
            <h2 className="text-[15px] font-medium text-white">
              DOB complaints
            </h2>
            <p className="mt-1 text-xs text-white/40">By complaint category</p>
            <div className="mt-5">
              <BarList items={stats.dob.breakdown} />
            </div>
            <div className="mt-6 border-t border-white/[0.06] pt-5">
              <TrendChart values={stats.dob.monthly} months={stats.months} />
            </div>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm">
            <h2 className="text-[15px] font-medium text-white">
              311 complaints
            </h2>
            <p className="mt-1 text-xs text-white/40">Top complaint types</p>
            <div className="mt-5">
              <BarList items={stats.complaints311.breakdown} />
            </div>
            <div className="mt-6 border-t border-white/[0.06] pt-5">
              <TrendChart
                values={stats.complaints311.monthly}
                months={stats.months}
              />
            </div>
          </section>
        </div>

        <div>
          <h2 className="mb-4 text-2xl font-light text-white">
            Recent activity
          </h2>
          <RecentTabs
            data={{
              hpd: stats.hpd,
              dob: stats.dob,
              complaints311: stats.complaints311,
            }}
          />
        </div>
      </div>
    </main>
  );
}
