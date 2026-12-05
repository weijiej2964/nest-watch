"use client";

/**
 * Dashboard tab for one building: HPD + DOB + 311, in the same style as the area dashboard.
 * Each source loads on its own, when its tab is opened.
 * Order in this file: types -> data helpers -> layout pieces -> charts -> loading hook -> exported Dashboard.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import * as d3 from "d3";
import type { StatRow } from "@/app/api/building-stats/route";

/* ---------- Types & constants ---------- */
type Row = StatRow & { t: number; ct: number | null }; // t = issued time, ct = closed time (ms)
type Scope = "all" | "open" | "closed";
type View = "HPD" | "311" | "DOB";
type Item = { label: string; value: number; tone?: string }; // tone = "r,g,b"
type SlowType = { label: string; medianDays: number; sampleSize: number };
type SourceState = { status: "idle" | "loading" | "ready" | "error"; rows: Row[]; message?: string };

/** Tabs in display order (same order as the area page), with the wording each one uses. */
const TABS: View[] = ["HPD", "311", "DOB"];
const INFO: Record<View, { tab: string; name: string; noun: string; verb: string; typeNoun: string; closureNote: string }> = {
  HPD: {
    tab: "HPD · housing", name: "HPD", noun: "violations", verb: "recorded", typeNoun: "problems",
    closureNote: "Median days from inspection to the recorded status date.",
  },
  "311": {
    tab: "311 · resident reports", name: "311", noun: "complaints", verb: "reported", typeNoun: "complaint types",
    closureNote: "Median days from the request being made to it being marked closed.",
  },
  DOB: {
    tab: "DOB · buildings", name: "DOB", noun: "violations", verb: "issued", typeNoun: "violation types",
    closureNote: "Median days from issue date to disposition date.",
  },
};

const DAY = 86400000;
const TONE = { blue: "125,170,255", teal: "94,200,180", amber: "242,178,74", rose: "251,113,133", violet: "167,139,250", white: "255,255,255" };
const TINT = { blue: "170,200,255", amber: "250,205,130", teal: "135,225,205", rose: "252,155,170", violet: "195,175,252" }; // brighter, for KPI numbers
const rgba = (tone: string, alpha: number) => `rgba(${tone},${alpha})`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FLOOR_NAMES: Record<string, string> = { "All Stories": "All", "Yards / Courts": "Yard", "Fire Escape": "Fire esc", Basement: "Bsmt" };
const CLOSE_BUCKETS = [
  { label: "≤1 mo", min: -1, max: 30, tone: TONE.teal },
  { label: "1–3 mo", min: 30, max: 90, tone: TONE.teal },
  { label: "3–6 mo", min: 90, max: 180, tone: TONE.amber },
  { label: "6–12 mo", min: 180, max: 365, tone: TONE.amber },
  { label: "1–2 yr", min: 365, max: 730, tone: TONE.rose },
  { label: "2+ yr", min: 730, max: Infinity, tone: TONE.rose },
]; // fast = teal, slow = rose

/* ---------- Formatting ---------- */
const formatNumber = (n: number) => new Intl.NumberFormat("en-US").format(n);
const percent = (part: number, whole: number) => (whole ? Math.round((100 * part) / whole) : 0);
const capitalize = (text: string) => text.replace(/^./, (c) => c.toUpperCase());

/** Days -> short text. 12 -> "12 days", 200 -> "7 months", 900 -> "2.5 years". */
function formatDays(days: number | null | undefined): string {
  if (days === null || days === undefined) return "—";
  if (days < 60) return `${Math.round(days)} days`;
  if (days < 730) return `${Math.round(days / 30)} months`;
  return `${(days / 365).toFixed(1)} years`;
}

/* ---------- Data helpers (no React, no drawing) ---------- */

/** Date string -> Date. In: "2024-03-15". Out: Date at local midnight. */
const parseDate = (iso: string) => new Date(iso + "T00:00:00");

/** Adds timestamps to an API record. In: StatRow. Out: Row. */
const toRow = (r: StatRow): Row => ({ ...r, t: +parseDate(r.date), ct: r.closed ? +parseDate(r.closed) : null });

/** The "type" of a record: HPD problem, DOB violation type or 311 complaint type. */
const typeOf = (r: Row) => r.issue ?? r.category;

/** Keeps open, closed or all rows. */
const filterByScope = (rows: Row[], scope: Scope) => (scope === "all" ? rows : rows.filter((r) => r.open === (scope === "open")));

/** Days from issue to close, or null if still open / unknown. */
const daysToClose = (r: Row) => (r.open || r.ct === null ? null : (r.ct - r.t) / DAY);
const closedDurations = (rows: Row[]) => rows.map(daysToClose).filter((d): d is number => d !== null);

/** Counts rows per category, biggest first. Key picker returns undefined to skip a row. */
function countBy(rows: Row[], keyOf: (r: Row) => string | undefined): Item[] {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const key = keyOf(r);
    if (key !== undefined) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts, ([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

/** Sort key so floors read Cellar, Basement, 1, 2, 3 ... then special names. */
function floorOrder(floor: string): number {
  const name = floor.toLowerCase();
  if (name === "cellar") return -2;
  if (name === "basement") return -1;
  return Number.isNaN(Number(floor)) ? 1000 : Number(floor);
}

/** Violations on the 14 busiest floors, in building order. */
const floorCounts = (rows: Row[]): Item[] =>
  countBy(rows, (r) => r.story)
    .slice(0, 14)
    .sort((a, b) => floorOrder(a.label) - floorOrder(b.label) || a.label.localeCompare(b.label))
    .map((f) => ({ label: FLOOR_NAMES[f.label] ?? f.label, value: f.value }));

/** The 7 apartments with most violations. */
const apartmentCounts = (rows: Row[]): Item[] =>
  countBy(rows, (r) => r.apt).slice(0, 7).map((a) => ({ label: `Apt ${a.label}`, value: a.value }));

/** Month color: winter blue, spring teal, summer amber, fall rose. */
const seasonTone = (m: number) => (m === 11 || m <= 1 ? TONE.blue : m <= 4 ? TONE.teal : m <= 7 ? TONE.amber : TONE.rose);

/** Violations per calendar month, all years combined. */
const seasonality = (rows: Row[]): Item[] =>
  MONTHS.map((label, m) => ({ label, tone: seasonTone(m), value: rows.filter((r) => new Date(r.t).getMonth() === m).length }));

/** How many different years each problem appeared in (chronic = high). */
function recurringProblems(rows: Row[]): Item[] {
  const years = d3.rollup(rows, (g) => new Set(g.map((r) => new Date(r.t).getFullYear())).size, (r) => typeOf(r));
  return Array.from(years, ([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 8);
}

/** Everything the charts need, computed from the filtered rows.
 *  In: rows (all filters applied), typeSource (same but without the clicked type, so the type list stays complete), now. */
function analyze(rows: Row[], typeSource: Row[], now: Date) {
  const total12 = rows.filter((r) => r.t >= +d3.timeMonth.offset(d3.timeMonth.floor(now), -12)).length; // latest 12 months

  const durations = closedDurations(rows);
  const byType = d3.rollup(
    rows.filter((r) => daysToClose(r) !== null),
    (g) => ({ n: g.length, median: d3.median(g, (r) => daysToClose(r)!) ?? 0 }),
    typeOf,
  );
  const slowest: SlowType[] = Array.from(byType, ([label, s]) => ({ label, medianDays: Math.round(s.median), sampleSize: s.n }))
    .filter((p) => p.sampleSize >= 3)
    .sort((a, b) => b.medianDays - a.medianDays)
    .slice(0, 7);

  return {
    total: rows.length,
    total12,
    open: rows.filter((r) => r.open).length,
    medianDays: d3.median(durations) ?? null,
    closedCount: durations.length,
    closeSpeed: CLOSE_BUCKETS.map((b) => ({ label: b.label, tone: b.tone, value: durations.filter((d) => d > b.min && d <= b.max).length })),
    slowest,
    breakdown: countBy(typeSource, typeOf).slice(0, 9),
    recent: [...rows].sort((a, b) => b.t - a.t).slice(0, 8),
  };
}

/* ---------- Layout pieces ---------- */
function Panel({ title, note, children, className = "" }: { title: string; note: string; children: ReactNode; className?: string }) {
  return (
    <section className={`h-full min-w-0 rounded-2xl border border-white/10 bg-white/[0.03] p-6 ${className}`}>
      <h3 className="text-[15px] font-medium text-white">{title}</h3>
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
      <p className="text-xs text-white/50">Loading {name} data… this can take a few seconds.</p>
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
const PLOT_HEIGHT = "h-44"; // all column charts share this height so they line up

/** Columns with a bold value on top and a label below. Item tone overrides the default tone. */
function Columns({ items, tone = TONE.white, caption, emptyText }: { items: Item[]; tone?: string; caption: string; emptyText: string }) {
  if (!items.some((i) => i.value > 0)) return <Empty>{emptyText}</Empty>;
  const max = Math.max(1, ...items.map((i) => i.value));

  return (
    <div>
      <div className="mb-5 text-xs text-white/50">{caption}</div>
      <div className={`flex ${PLOT_HEIGHT} items-end gap-2 border-b border-white/[0.08]`}>
        {items.map((item) => (
          <div key={item.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
            <span className="text-[11px] font-bold text-white/90">{formatNumber(item.value)}</span>
            <div className="w-full rounded-t-sm" title={`${item.label}: ${item.value}`}
              style={{ height: `${(item.value / max) * 78}%`, minHeight: item.value ? 2 : 0, background: rgba(item.tone ?? tone, 0.55) }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        {items.map((item) => <p key={item.label} title={item.label} className="min-w-0 flex-1 truncate text-center text-[10px] text-white/40 sm:text-xs">{item.label}</p>)}
      </div>
    </div>
  );
}

/** Median days to close, per type. */
function ClosureChart({ items }: { items: SlowType[] }) {
  if (!items.length) return <Empty>Not enough closed records yet. A type needs at least three records with a valid end date.</Empty>;
  const max = Math.max(1, ...items.map((i) => i.medianDays));

  return (
    <div className="space-y-4">
      {items.map((item) => (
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
function Bars({ items, tone, emptyText, unit, onSelect, active }: {
  items: Item[]; tone: string; emptyText: string; unit?: string; onSelect?: (label: string) => void; active?: string | null;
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
            <span className="shrink-0 text-sm font-semibold tabular-nums text-white">{formatNumber(item.value)}{unit ? ` ${unit}` : ""}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="h-full rounded-full" style={{ width: `${(item.value / max) * 100}%`, background: rgba(tone, 0.6) }} />
          </div>
        </button>
      ))}
    </div>
  );
}

/** Latest records for this building. */
function RecentRecords({ rows, view }: { rows: Row[]; view: View }) {
  if (!rows.length) return <Empty>No recent records found.</Empty>;

  return (
    <div className="divide-y divide-white/[0.06]">
      {rows.map((r, i) => {
        const meta = view === "HPD"
          ? [r.category, r.story ? `Floor ${r.story}` : null, r.apt ? `Apt ${r.apt}` : null].filter(Boolean).join(" · ")
          : "";
        return (
          <div key={`${r.date}-${i}`} className="grid grid-cols-1 gap-2 py-3.5 sm:grid-cols-[1fr_auto] sm:items-center">
            <div className="min-w-0">
              <p className="text-sm font-medium text-white/85">{typeOf(r)}</p>
              {meta && <p className="mt-0.5 text-xs text-white/50">{meta}</p>}
              {r.desc && <p className="mt-0.5 break-words text-xs text-white/40">{r.desc}</p>}
            </div>
            <div className="text-xs text-white/40 sm:text-right">
              <p>{new Date(r.t).toLocaleDateString()}</p>
              <p className="mt-0.5">{r.open ? "Open" : r.ct ? `Closed ${new Date(r.ct).toLocaleDateString()}` : "Closed"}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Loading (one request per source, only when opened) ---------- */

/** Out: state per source, and load(source, manual). Hovering a tab preloads it (manual = false);
 *  a click or "Try again" (manual = true) also retries a source that failed. */
function useBuildingSources(bin: string) {
  const idle: SourceState = { status: "idle", rows: [] };
  const [sources, setSources] = useState<Record<View, SourceState>>({ HPD: idle, "311": idle, DOB: idle });
  const started = useRef(new Set<View>()); // loading or loaded
  const failed = useRef(new Set<View>());
  const controller = useRef<AbortController | null>(null);

  const load = useCallback((source: View, manual: boolean) => {
    const signal = controller.current?.signal;
    if (!signal || started.current.has(source) || (!manual && failed.current.has(source))) return;
    started.current.add(source);
    failed.current.delete(source);
    setSources((s) => ({ ...s, [source]: { status: "loading", rows: [] } }));

    fetch(`/api/building-stats?bin=${encodeURIComponent(bin)}&source=${source}`, { signal })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error ?? "Request failed.");
        setSources((s) => ({ ...s, [source]: { status: "ready", rows: (json.rows as StatRow[]).map(toRow) } }));
      })
      .catch((error: unknown) => {
        if (signal.aborted) return;
        started.current.delete(source);
        failed.current.add(source);
        setSources((s) => ({
          ...s,
          [source]: { status: "error", rows: [], message: error instanceof Error ? error.message : "Could not load." },
        }));
      });
  }, [bin]);

  useEffect(() => {
    const c = new AbortController();
    controller.current = c;
    started.current.clear();
    failed.current.clear();
    load("HPD", true); // first tab loads right away, the others wait until they are opened
    return () => c.abort();
  }, [load]);

  return { sources, load };
}

/* ---------- One source's page ---------- */

/** Filters one source's rows and draws KPIs and charts. */
function SourceBody({ view, rows, scope, rentOnly, type, onType, now }: {
  view: View; rows: Row[]; scope: Scope; rentOnly: boolean; type: string | null; onType: (v: string | null) => void; now: Date;
}) {
  const info = INFO[view];
  if (rows.length === 0) return <Panel title={`No ${info.name} records`} note="Nothing was found for this building."><Empty>This building has no {info.name} records in NYC Open Data.</Empty></Panel>;

  // Filters, step by step: status -> rent-impairing (HPD) -> clicked type.
  const typeSource = filterByScope(rows, scope).filter((r) => view !== "HPD" || !rentOnly || r.rent);
  const filtered = type ? typeSource.filter((r) => typeOf(r) === type) : typeSource;
  if (filtered.length === 0) return <Panel title="No matching records" note="Nothing matches these filters."><Empty>Try All, or turn some filters off.</Empty></Panel>;

  const a = analyze(filtered, typeSource, now);
  const openOverYear = filtered.filter((r) => r.open && r.t < +now - 365 * DAY).length;
  const selectType = (label: string) => onType(type === label ? null : label);
  const hpd = view === "HPD";

  return (
    <>
      {/* KPIs */}
      <div className={`grid grid-cols-2 gap-4 ${hpd ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        <Stat tone={TINT.blue} label={`${capitalize(info.noun)} (all time)`} value={formatNumber(a.total)} detail={`${formatNumber(a.total12)} in the latest 12 months`} />
        <Stat tone={TINT.amber} label="Still open" value={formatNumber(a.open)} detail={`${percent(a.open, a.total)}% of total`} />
        <Stat tone={TINT.violet} label="Median time to close" value={formatDays(a.medianDays)}
          detail={a.closedCount ? `Based on ${formatNumber(a.closedCount)} closed records` : "No closed records with an end date"} />
        {hpd && <Stat tone={TINT.rose} label="Open over 1 year" value={formatNumber(openOverYear)} detail="Long-standing problems" />}
      </div>

      {/* charts: two per row. Lists sit side by side, column charts sit side by side. */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
        <Panel title={`Most common ${info.typeNoun}`} note="Click a type to filter the whole page.">
          <Bars items={a.breakdown} tone={TONE.teal} emptyText="No types are available." onSelect={selectType} active={type} />
        </Panel>
        <Panel title="Which problems take longest to close?" note={info.closureNote}>
          <ClosureChart items={a.slowest} />
        </Panel>

        <Panel title="How fast records close" note="Time from start to the recorded end date." className={hpd ? "" : "lg:col-span-2"}>
          <Columns items={a.closeSpeed} caption="Number of records, grouped by how long they took to close"
            emptyText="No records with a valid end date, so closing speed cannot be shown." />
        </Panel>
        {hpd && (
          <>
            <Panel title="Seasonality" note="Violations by calendar month, all years combined. Shows when problems like heat spike.">
              <Columns items={seasonality(filtered)} caption="Number of violations per month" emptyText="No records to show." />
            </Panel>

            <Panel title="Recurring problems" note="Number of different years each problem showed up in. Long bars mean chronic issues.">
              <Bars items={recurringProblems(filtered)} tone={TONE.rose} unit="yrs" emptyText="No recurring problems found." />
            </Panel>
            <Panel title="Apartments with the most violations" note="Number of violations per apartment.">
              <Bars items={apartmentCounts(filtered)} tone={TONE.blue} emptyText="No apartment-level records." />
            </Panel>

            <Panel title="Where in the building" note="Violations by floor." className="lg:col-span-2">
              <Columns items={floorCounts(filtered)} tone={TONE.violet} caption="Number of violations per floor" emptyText="No floor data is available." />
            </Panel>
          </>
        )}
      </div>

      <Panel title="Recent activity" note={`Latest ${a.recent.length} records for this building.`}>
        <RecentRecords rows={a.recent} view={view} />
      </Panel>
    </>
  );
}

/* ---------- Dashboard (exported) ---------- */

/** Dashboard tab for one building. In: bin (7-digit building id from the URL). */
export default function BuildingDashboard({ bin }: { bin: string }) {
  const { sources, load } = useBuildingSources(bin);
  const [view, setView] = useState<View>("HPD");
  const [scope, setScope] = useState<Scope>("all");
  const [rentOnly, setRentOnly] = useState(false);
  const [type, setType] = useState<string | null>(null);
  const [now] = useState(() => new Date());
  const current = sources[view];
  const info = INFO[view];

  return (
    <div className="space-y-6">
      {/* filters */}
      <div className="flex flex-wrap items-center gap-3">
        <Segmented<View> label="Data source" value={view}
          onChange={(v) => { setView(v); setType(null); load(v, true); }} onPreload={(v) => load(v, false)}
          options={TABS.map((v) => ({ v, t: INFO[v].tab + (sources[v].status === "loading" ? " …" : "") }))} />
        <Segmented<Scope> label="Status" value={scope} onChange={(v) => { setScope(v); setType(null); }}
          options={[{ v: "all", t: "All" }, { v: "open", t: "Open" }, { v: "closed", t: "Closed" }]} />
        {view === "HPD" && (
          <button type="button" aria-pressed={rentOnly} onClick={() => { setRentOnly(!rentOnly); setType(null); }}
            className={`rounded-lg border px-3 py-2 text-xs transition-colors ${rentOnly ? "border-white bg-white text-[#060608]" : "border-white/10 text-white/50 hover:text-white"}`}>
            Rent-impairing only
          </button>
        )}
        {type && (
          <button type="button" onClick={() => setType(null)} className="rounded-lg border border-white/25 bg-white/[0.08] px-3 py-2 text-xs text-white">
            {type} ✕
          </button>
        )}
      </div>

      {current.status === "error" ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-sm text-white/60">
          Could not load {info.name} data for this building.
          <button type="button" onClick={() => load(view, true)} className="rounded-lg border border-white/25 bg-white/[0.08] px-3 py-1.5 text-xs text-white">
            Try again
          </button>
        </div>
      ) : current.status === "ready" ? (
        <SourceBody view={view} rows={current.rows} scope={scope} rentOnly={rentOnly} type={type} onType={setType} now={now} />
      ) : (
        <TabSkeleton name={info.name} />
      )}

      <p className="text-xs leading-5 text-white/30">
        Source: NYC Open Data, capped at 5,000 records per source. HPD problem types are keyword groupings, not official
        classifications, and HPD status dates may not match actual repair dates. DOB records are violations; their close
        date is the disposition date. 311 covers all resident reports for this tax lot, not just housing-related ones, and
        is not confirmed violations.
      </p>
    </div>
  );
}