"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { scaleLinear } from "d3";
import CityBackdrop from "@/components/CityBackdrop";
// type-only imports: the server module (Firestore) must never end up in the browser bundle
import type { Agency, AgencyResult, AgencyStats, AreaStats, BreakdownItem } from "@/lib/areaStats";
import { loadAreaAgency } from "@/lib/areaActions";

type Scope = "all" | "open" | "closed";

/** Tabs in display order, with the wording each one uses. */
const TABS: Agency[] = ["hpd", "311", "dob"];
const AGENCY_INFO: Record<Agency, {
  tab: string; name: string; hero: string; noun: string; verb: string; typeNoun: string; closureNote: string;
}> = {
  hpd: {
    tab: "HPD · housing", name: "HPD", hero: "Housing violations", noun: "violations", verb: "recorded", typeNoun: "violation types",
    closureNote: "Median days from inspection to the recorded status date.",
  },
  "311": {
    tab: "311 · resident reports", name: "311", hero: "Resident 311 reports", noun: "complaints", verb: "reported", typeNoun: "complaint types",
    closureNote: "Median days from the request being made to it being marked closed.",
  },
  dob: {
    tab: "DOB · buildings", name: "DOB", hero: "Building complaints", noun: "complaints", verb: "filed", typeNoun: "complaint types",
    closureNote: "Median days from complaint entry to disposition date.",
  },
};

/* ---------- Colors (soft tones shared with the building dashboard) ---------- */
const TONE = { blue: "125,170,255", teal: "94,200,180", amber: "242,178,74", rose: "251,113,133", violet: "167,139,250" };
const TINT = { blue: "170,200,255", amber: "250,205,130", teal: "135,225,205", rose: "252,155,170", violet: "195,175,252" }; // brighter, for KPI numbers
const rgba = (tone: string, alpha: number) => `rgba(${tone},${alpha})`;
const SPEED_TONES = [TONE.teal, TONE.teal, TONE.amber, TONE.amber, TONE.rose, TONE.rose]; // fast = teal, slow = rose

/* ---------- Formatting ---------- */
const formatNumber = (n: number) => new Intl.NumberFormat("en-US").format(n);
const capitalize = (text: string) => text.replace(/^./, (c) => c.toUpperCase());
const formatChange = (v: number | null) => (v === null ? "N/A" : `${v > 0 ? "+" : ""}${v.toFixed(1)}%`);

/** Days -> short text. 12 -> "12 days", 200 -> "7 months", 900 -> "2.5 years". */
function formatDays(days: number | null): string {
  if (days === null) return "—";
  if (days < 60) return `${Math.round(days)} days`;
  if (days < 730) return `${Math.round(days / 30)} months`;
  return `${(days / 365).toFixed(1)} years`;
}

/* ---------- Layout pieces ---------- */
function Panel({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="h-full min-w-0 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
      <h2 className="text-[15px] font-medium text-white">{title}</h2>
      <p className="mt-1 text-xs text-white/40">{note}</p>
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** KPI card: bold number in a soft color, with a faint matching tint on the card. */
function Stat({ label, value, detail, tone }: { label: string; value: string; detail: string; tone: string }) {
  return (
    <div className="min-w-0 rounded-2xl border p-5" style={{ background: rgba(tone, 0.05), borderColor: rgba(tone, 0.18) }}>
      <p className="flex items-center gap-2 text-xs text-white/55">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: rgba(tone, 0.9) }} />
        {label}
      </p>
      <p className="mt-2 text-3xl font-bold tracking-tight" style={{ color: rgba(tone, 1) }}>{value}</p>
      <p className="mt-1 text-xs text-white/40">{detail}</p>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-8 text-sm leading-6 text-white/35">{children}</p>;
}

/** Row of toggle buttons where one is active. `onPreload` fires on hover/focus so a tab can start loading before the click. */
function Segmented<T extends string>({ value, options, onChange, label, onPreload }: {
  value: T; options: { v: T; t: string }[]; onChange: (v: T) => void; label: string; onPreload?: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
      {options.map((o) => (
        <button key={o.v} type="button" aria-pressed={value === o.v} onClick={() => onChange(o.v)}
          onPointerEnter={() => onPreload?.(o.v)} onFocus={() => onPreload?.(o.v)}
          className={`rounded-md px-3 py-1.5 text-xs transition-colors ${value === o.v ? "bg-white text-[#060608]" : "text-white/50 hover:text-white"}`}>
          {o.t}
        </button>
      ))}
    </div>
  );
}

/** Placeholder shown while a tab's data is being fetched. */
function TabSkeleton({ name }: { name: string }) {
  const block = "animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]";
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <p className="text-xs text-white/50">Loading {name} data… the first load of a zip can take a few seconds.</p>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className={`${block} h-28`} />)}
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className={`${block} h-72`} />
        <div className={`${block} h-72`} />
      </div>
    </div>
  );
}

/* ---------- Charts ---------- */
const PLOT_HEIGHT = "h-44"; // trend chart and speed chart share this so they line up

/** Monthly bars: latest 12 months next to the same months a year earlier, with a y axis and value labels. */
function TrendChart({ stats }: { stats: AgencyStats }) {
  if (!stats.monthly.length) return <Empty>No monthly records are available.</Empty>;

  const peak = Math.max(1, ...stats.monthly.flatMap((m) => [m.current, m.previous]));
  const axis = scaleLinear().domain([0, peak]).nice();
  const top = axis.domain()[1];
  const ticks = axis.ticks(4);
  const percentOfTop = (value: number) => `${(value / top) * 100}%`;
  const columns = "grid grid-cols-12 gap-1.5 sm:gap-3";

  return (
    <div>
      <div className="mb-5 flex flex-wrap gap-4 text-xs text-white/50">
        <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: rgba(TONE.blue, 0.8) }} />Latest 12 complete months</span>
        <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-white/25" />Previous year</span>
      </div>

      <div className="flex">
        {/* y axis numbers */}
        <div className={`relative ${PLOT_HEIGHT} w-9 shrink-0`}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-2 translate-y-1/2 text-[10px] tabular-nums text-white/35" style={{ bottom: percentOfTop(t) }}>
              {formatNumber(t)}
            </span>
          ))}
        </div>

        <div className="min-w-0 flex-1">
          <div className={`relative ${PLOT_HEIGHT}`}>
            {/* grid lines */}
            {ticks.map((t) => (
              <div key={t} className="pointer-events-none absolute inset-x-0 border-t border-white/[0.06]" style={{ bottom: percentOfTop(t) }} />
            ))}
            {/* bars */}
            <div className={`absolute inset-0 grid-rows-1 ${columns}`}>
              {stats.monthly.map((m, i) => (
                <div key={`${m.month}-${i}`} className="flex h-full items-end justify-center gap-0.5 sm:gap-1">
                  <div title={`Previous year: ${m.previous}`} className="w-1/2 max-w-5 rounded-t-sm bg-white/20"
                    style={{ height: percentOfTop(m.previous), minHeight: m.previous ? 2 : 0 }} />
                  <div title={`Latest year: ${m.current}`} className="relative w-1/2 max-w-5 rounded-t-sm"
                    style={{ height: percentOfTop(m.current), minHeight: m.current ? 2 : 0, background: rgba(TONE.blue, 0.6) }}>
                    <span className="absolute bottom-full left-1/2 mb-0.5 hidden -translate-x-1/2 text-[10px] font-bold text-white/85 sm:block">
                      {formatNumber(m.current)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          {/* month labels */}
          <div className={`mt-2 ${columns}`}>
            {stats.monthly.map((m, i) => <p key={`${m.month}-${i}`} className="text-center text-[10px] text-white/40 sm:text-xs">{m.month}</p>)}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Columns showing how many records closed within each time bucket. Same height as the trend chart. */
function SpeedChart({ items }: { items: BreakdownItem[] }) {
  if (!items.some((i) => i.value > 0)) {
    return <Empty>No records with a valid end date, so closing speed cannot be shown.</Empty>;
  }
  const max = Math.max(1, ...items.map((i) => i.value));

  return (
    <div>
      <div className="mb-5 text-xs text-white/50">Number of records, grouped by how long they took to close</div>
      <div className={`flex ${PLOT_HEIGHT} items-end gap-2 border-b border-white/[0.08]`}>
        {items.map((item, i) => (
          <div key={item.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
            <span className="text-[11px] font-bold text-white/90">{formatNumber(item.value)}</span>
            <div className="w-full rounded-t-sm" title={`${item.label}: ${item.value}`}
              style={{ height: `${(item.value / max) * 78}%`, minHeight: item.value ? 2 : 0, background: rgba(SPEED_TONES[i], 0.55) }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        {items.map((item) => <p key={item.label} className="flex-1 text-center text-[10px] text-white/40 sm:text-xs">{item.label}</p>)}
      </div>
    </div>
  );
}

/** Median days to close, per issue type. */
function ClosureChart({ stats }: { stats: AgencyStats }) {
  if (!stats.slowestIssues.length) {
    return <Empty>Not enough closed records yet. A type needs at least three records with a valid end date.</Empty>;
  }
  const max = Math.max(1, ...stats.slowestIssues.map((i) => i.medianDays));

  return (
    <div className="space-y-4">
      {stats.slowestIssues.map((item) => (
        <div key={item.label} className="min-w-0">
          <div className="mb-1.5 flex items-start justify-between gap-3">
            <span className="min-w-0 break-words text-sm text-white/80">{item.label}</span>
            <span className="shrink-0 text-sm font-semibold tabular-nums text-white">{formatNumber(item.medianDays)} days</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="h-full rounded-full" style={{ width: `${(item.medianDays / max) * 100}%`, background: rgba(TONE.amber, 0.55) }} />
          </div>
          <p className="mt-1 text-xs text-white/35">{formatNumber(item.sampleSize)} records</p>
        </div>
      ))}
    </div>
  );
}

/** Horizontal bars for any { label, value } list. Pass onSelect to make rows clickable (filters the page). */
function Bars({ items, tone, emptyText, onSelect, active }: {
  items: BreakdownItem[]; tone: string; emptyText: string; onSelect?: (label: string) => void; active?: string | null;
}) {
  if (!items.length) return <Empty>{emptyText}</Empty>;
  const max = Math.max(1, ...items.map((i) => i.value));

  return (
    <div className="space-y-4">
      {items.map((item) => (
        <button key={item.label} type="button" disabled={!onSelect} onClick={() => onSelect?.(item.label)}
          className={`block w-full text-left ${active && active !== item.label ? "opacity-40" : ""} ${onSelect ? "cursor-pointer" : "cursor-default"}`}>
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <span className="min-w-0 text-sm text-white/75">{item.label}</span>
            <span className="shrink-0 text-sm font-semibold tabular-nums text-white">{formatNumber(item.value)}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="h-full rounded-full" style={{ width: `${(item.value / max) * 100}%`, background: rgba(tone, 0.6) }} />
          </div>
        </button>
      ))}
    </div>
  );
}

/** Buildings with the most open records. Each row opens that building's page. */
function BuildingRanking({ stats, zip }: { stats: AgencyStats; zip: string }) {
  if (!stats.worstBuildings.length) return <Empty>No address rankings are available.</Empty>;

  return (
    <div className="divide-y divide-white/[0.06]">
      {stats.worstBuildings.map((b, i) => {
        const canOpen = /^\d{7}$/.test(b.bin);
        const href = `/details?${new URLSearchParams({ bin: b.bin, address: `${b.address}, New York, NY ${zip}` })}`;
        const row = (
          <div className="flex items-center gap-3 py-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/10 text-[11px] text-white/50">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm capitalize text-white/80">{b.address.toLowerCase()}</p>
              <p className="mt-0.5 text-xs text-white/35">{formatNumber(b.total)} records in 24 months</p>
            </div>
            <span className="shrink-0 text-sm font-semibold tabular-nums text-white">{formatNumber(b.openCount)} <span className="text-xs font-normal text-white/40">open</span></span>
          </div>
        );
        return canOpen
          ? <Link key={b.address} href={href} className="block transition-colors hover:bg-white/[0.03]">{row}</Link>
          : <div key={b.address}>{row}</div>;
      })}
    </div>
  );
}

function RecentRecords({ stats }: { stats: AgencyStats }) {
  if (!stats.recent.length) return <Empty>No recent records found.</Empty>;

  return (
    <div className="divide-y divide-white/[0.06]">
      {stats.recent.map((item) => (
        <div key={`${item.id}-${item.date}`} className="grid grid-cols-1 gap-2 py-3.5 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="min-w-0">
            <p className="text-sm font-medium text-white/85">{item.title}</p>
            <p className="mt-0.5 break-words text-xs capitalize text-white/40">{item.address.toLowerCase()}</p>
          </div>
          <div className="text-xs text-white/40 sm:text-right">
            <p>{item.date ? new Date(item.date).toLocaleDateString() : "Date unavailable"}</p>
            <p className="mt-0.5">{item.status}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- Dashboard ---------- */

/** key={zip} makes React start with fresh state (loaded tabs, filters) when a different zip is opened. */
export default function AreaDashboard({ stats }: { stats: AreaStats }) {
  return <Dashboard key={stats.zip} stats={stats} />;
}

function Dashboard({ stats }: { stats: AreaStats }) {
  const firstTab = TABS.find((a) => stats.results[a]) ?? "hpd";
  const [agency, setAgency] = useState<Agency>(firstTab);
  const [scope, setScope] = useState<Scope>("all");
  const [type, setType] = useState<string | null>(null);

  // Tabs load on demand. `results` starts with what the server sent (HPD) and grows as tabs are opened.
  const [results, setResults] = useState<Partial<Record<Agency, AgencyResult>>>(stats.results);
  const [loading, setLoading] = useState<Partial<Record<Agency, boolean>>>({});
  const [loadFailed, setLoadFailed] = useState<Partial<Record<Agency, boolean>>>({});
  const resultsRef = useRef(results);
  const inflight = useRef(new Set<Agency>());
  const failedRef = useRef(new Set<Agency>()); // tabs whose last load failed: only the retry button reloads them, never a hover
  useEffect(() => { resultsRef.current = results; }, [results]);

  /** Fetches one tab's data (once). `force` refetches, used by the retry buttons. */
  const loadAgency = useCallback((target: Agency, force = false) => {
    if (inflight.current.has(target)) return;
    if (!force && (resultsRef.current[target] || failedRef.current.has(target))) return;
    failedRef.current.delete(target);

    inflight.current.add(target);
    setLoading((prev) => ({ ...prev, [target]: true }));
    setLoadFailed((prev) => ({ ...prev, [target]: false }));

    loadAreaAgency(stats.zip, target)
      .then((result: AgencyResult) => setResults((prev) => ({ ...prev, [target]: result })))
      .catch((error) => {
        console.error(`Could not load ${target}:`, error);
        failedRef.current.add(target);
        setLoadFailed((prev) => ({ ...prev, [target]: true }));
      })
      .finally(() => {
        inflight.current.delete(target);
        setLoading((prev) => ({ ...prev, [target]: false }));
      });
  }, [stats.zip]);

  const info = AGENCY_INFO[agency];
  const result = results[agency];
  const variants = result?.variants ?? {};

  // Pick the pre-computed result for the current filters (falls back to the unfiltered one).
  const key = `${scope}|${type ?? "all"}`;
  const s = result ? (key === "all|all" ? result.stats : variants[key] ?? result.stats) : null;

  const selectType = (label: string) => {
    if (type === label) return setType(null);
    if (variants[`${scope}|${label}`]) setType(label); // only types that have pre-computed results
  };
  const changeAgency = (next: Agency) => { setAgency(next); setType(null); loadAgency(next, failedRef.current.has(next)); };

  const change = s?.yearOverYearChange ?? null;
  const changeTone = change === null ? TINT.violet : change > 0 ? TINT.rose : TINT.teal;

  return (
    <main className="min-h-screen bg-[#060608]">
      <div className="relative h-[44vh] min-h-[300px] overflow-hidden">
        <CityBackdrop />
        <div className="relative z-10 mx-auto flex h-full max-w-6xl flex-col justify-end px-6 pb-10">
          <Link href="/area" className="mb-6 text-xs text-white/40 transition-colors hover:text-white">← Back to area search</Link>
          <p className="text-xs font-medium tracking-wide text-white/50">Area statistics{stats.borough ? ` · ${stats.borough}` : ""}</p>
          <h1 className="mt-3 text-5xl font-light leading-[1.1] text-white sm:text-6xl">
            <span className="italic text-white/60">Zip</span> {stats.zip}
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-white/50">
            {info.hero} in this neighborhood over the last 12 months.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        {/* filters */}
        <div className="flex flex-wrap items-center gap-3">
          <Segmented<Agency> label="Data source" value={agency} onChange={changeAgency} onPreload={loadAgency}
            options={TABS.map((a) => ({ v: a, t: AGENCY_INFO[a].tab + (loading[a] ? " …" : "") }))} />
          <Segmented<Scope> label="Status" value={scope} onChange={(v) => { setScope(v); setType(null); }}
            options={[{ v: "all", t: "All" }, { v: "open", t: "Open" }, { v: "closed", t: "Closed" }]} />
          {type && (
            <button type="button" onClick={() => setType(null)} className="rounded-lg border border-white/25 bg-white/[0.08] px-3 py-1.5 text-xs text-white">
              {type} ✕
            </button>
          )}
        </div>

        {/* the tab's data could not be fetched at all */}
        {!s && loadFailed[agency] && !loading[agency] && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-sm text-white/60">
            Could not load {info.name} data.
            <button type="button" onClick={() => loadAgency(agency, true)} className="rounded-lg border border-white/25 bg-white/[0.08] px-3 py-1.5 text-xs text-white">
              Try again
            </button>
          </div>
        )}

        {!s && !loadFailed[agency] && <TabSkeleton name={info.name} />}

        {s && (
          <>
            {/* the server answered, but the source itself failed (not cached, so a retry refetches) */}
            {s.error && (
              <p role="alert" className="flex flex-wrap items-center gap-3 text-xs text-white/50">
                {s.error}
                <button type="button" disabled={loading[agency]} onClick={() => loadAgency(agency, true)}
                  className="rounded-lg border border-white/25 bg-white/[0.08] px-3 py-1.5 text-white disabled:opacity-50">
                  {loading[agency] ? "Retrying…" : "Try again"}
                </button>
              </p>
            )}

            {/* KPIs */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Stat tone={TINT.blue} label={`${capitalize(info.noun)} (12 months)`} value={formatNumber(s.total)} detail="Latest 12 complete months" />
              <Stat tone={TINT.amber} label="Still open" value={formatNumber(s.open)} detail="Unresolved, last 24 months" />
              <Stat tone={changeTone} label="Change vs. previous year" value={formatChange(change)}
                detail={change === null ? "No previous-year records" : `${formatNumber(s.previousTotal)} the year before`} />
              <Stat tone={TINT.violet} label="Median time to close" value={formatDays(s.medianClosureDays)}
                detail={s.closureSampleSize ? `Based on ${formatNumber(s.closureSampleSize)} closed records` : "No closed records with an end date"} />
            </div>

            {/* row 1: two charts of about the same height */}
            <div className="grid grid-cols-1 items-stretch gap-6 xl:grid-cols-2">
              <Panel title={`When ${info.noun} were ${info.verb}`} note="Monthly count compared with the same months a year earlier.">
                <TrendChart stats={s} />
              </Panel>
              <Panel title="How fast records close" note="Time from start to the recorded end date.">
                <SpeedChart items={s.closeSpeed} />
              </Panel>
            </div>

            {/* row 2: two long lists */}
            <div className="grid grid-cols-1 items-stretch gap-6 xl:grid-cols-2">
              <Panel title="Which problems take longest to close?" note={info.closureNote}>
                <ClosureChart stats={s} />
              </Panel>
              <Panel title={`Most common ${info.typeNoun}`} note="Click a type to filter the whole page.">
                <Bars items={s.breakdown} tone={TONE.teal} emptyText="No issue types are available." onSelect={selectType} active={type} />
              </Panel>
            </div>

            {/* row 3 */}
            <div className="grid grid-cols-1 items-stretch gap-6 xl:grid-cols-2">
              <Panel title="Streets with the most records" note={`Where ${info.noun} cluster in this zip, latest 12 months.`}>
                <Bars items={s.streets} tone={TONE.violet} emptyText="No street data is available." />
              </Panel>
              <Panel
                title={agency === "311" ? "Addresses with the most open reports" : "Buildings with the most open records"}
                note={agency === "311" ? "311 has no building ID, so these rows don't link out." : "Click a building to open its full dashboard."}
              >
                <BuildingRanking stats={s} zip={stats.zip} />
              </Panel>
            </div>

            <Panel title="Recent activity" note={`Latest ${s.recent.length} records in the current reporting window.`}>
              <RecentRecords stats={s} />
            </Panel>
          </>
        )}

        <p className="text-xs leading-5 text-white/30">
          Source: NYC Open Data, capped at 50,000 records per dataset. HPD issue types are keyword groupings, not official
          classifications, and HPD status dates may not match actual repair dates. DOB complaint types group the official
          DOB category codes, and DOB complaints are not necessarily confirmed violations. 311 covers all resident reports in the zip, not just housing-related
          ones, is capped at the most recent 15,000 requests, and is not confirmed violations.
        </p>
      </div>
    </main>
  );
}