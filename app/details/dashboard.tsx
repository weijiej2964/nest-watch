"use client";

/**
 * Dashboard tab for one building: HPD + DOB filters and charts.
 * Order in this file: types -> data helpers -> chart pieces -> views -> exported Dashboard.
 * Each helper has a one-line comment: what it does, In (input), Out (output).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import * as d3 from "d3";
import type { StatRow } from "@/app/api/building-stats/route";

/* ---------- Types & constants ---------- */
type Row = StatRow & { t: number; ct: number | null }; // t = issued time, ct = closed time (ms)
type Range = 12 | 36 | 60 | 0; // months, 0 = all time
type Scope = "all" | "open" | "closed";
type View = "HPD" | "DOB";
type BarItem = { label: string; value: number; tone?: string }; // tone = "r,g,b"
type TimePoint = { date: Date; count: number };
type Periods = { interval: d3.CountableTimeInterval; dates: Date[]; labelFormat: string; tooltipFormat: string };

const DAY = 86400000;
const TONE = { white: "255,255,255", blue: "125,170,255", teal: "94,200,180", amber: "242,178,74", rose: "251,113,133", violet: "167,139,250" };
const rgba = (tone: string, alpha: number) => `rgba(${tone},${alpha})`;
const rgb = (tone: string) => `rgb(${tone})`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FLOOR_NAMES: Record<string, string> = { "All Stories": "All", "Yards / Courts": "Yard", "Fire Escape": "Fire esc", Basement: "Bsmt" };
const CLOSE_BUCKETS = [
  { label: "≤1 mo", min: -1, max: 30, tone: TONE.teal },
  { label: "1–3 mo", min: 30, max: 90, tone: TONE.teal },
  { label: "3–6 mo", min: 90, max: 180, tone: TONE.amber },
  { label: "6–12 mo", min: 180, max: 365, tone: TONE.amber },
  { label: "1–2 yr", min: 365, max: 730, tone: TONE.rose },
  { label: "2+ yr", min: 730, max: Infinity, tone: TONE.rose },
];

/* ---------- Data helpers (no React, no drawing) ---------- */

/** Date string -> Date. In: "2024-03-15". Out: Date at local midnight. */
const parseDate = (iso: string) => new Date(iso + "T00:00:00");

/** Adds timestamps to an API record. In: StatRow. Out: Row. */
const toRow = (r: StatRow): Row => ({ ...r, t: +parseDate(r.date), ct: r.closed ? +parseDate(r.closed) : null });

/** Days -> short text. In: 200. Out: "7 months". */
function formatDuration(days: number): string {
  if (days < 60) return `${Math.round(days)} days`;
  if (days < 730) return `${Math.round(days / 30)} months`;
  return `${(days / 365).toFixed(1)} years`;
}

/** Whole-number percentage. In: part, whole. Out: e.g. 25. */
const percent = (part: number, whole: number) => (whole ? Math.round((100 * part) / whole) : 0);

/** Keeps rows issued inside the time range. In: rows, range, now. Out: filtered rows. */
function filterByRange(rows: Row[], range: Range, now: Date): Row[] {
  if (range === 0) return rows;
  const start = +d3.timeMonth.offset(d3.timeMonth.floor(now), -(range - 1));
  return rows.filter((r) => r.t >= start);
}

/** Keeps open, closed or all rows. In: rows, scope. Out: filtered rows. */
const filterByScope = (rows: Row[], scope: Scope) => (scope === "all" ? rows : rows.filter((r) => r.open === (scope === "open")));

/** Builds the month/year buckets for time charts. In: range, now, oldest record time, "month"|"year". Out: Periods. */
function buildPeriods(range: Range, now: Date, earliest: number, unit: "month" | "year"): Periods {
  const interval: d3.CountableTimeInterval = unit === "month" ? d3.timeMonth : d3.timeYear;
  const start = range === 0 ? new Date(earliest) : d3.timeMonth.offset(d3.timeMonth.floor(now), -(range - 1));
  return {
    interval,
    dates: interval.range(interval.floor(start), interval.offset(interval.floor(now), 1)),
    labelFormat: unit === "month" ? "%b ’%y" : "%Y",
    tooltipFormat: unit === "month" ? "%B %Y" : "%Y",
  };
}

/** Counts rows per time bucket. In: rows, periods. Out: one point per bucket (0 if empty). */
function countPerPeriod(rows: Row[], p: Periods): TimePoint[] {
  const counts = d3.rollup(rows, (g) => g.length, (r) => +p.interval.floor(new Date(r.t)));
  return p.dates.map((date) => ({ date, count: counts.get(+date) ?? 0 }));
}

/** Was this violation unresolved at `time`? Close dates are approximate. */
const wasOpenAt = (r: Row, time: number) => r.t < time && (r.open || (r.ct !== null && r.ct >= time));

/** Unresolved violations at the end of each bucket. In: rows, periods, now. Out: one point per bucket. */
function openBacklog(rows: Row[], p: Periods, now: Date): TimePoint[] {
  return p.dates.map((date) => {
    const end = Math.min(+p.interval.offset(date, 1), +now);
    return { date, count: rows.filter((r) => wasOpenAt(r, end)).length };
  });
}

/** Days from issue to close, or null if still open / unknown. */
const daysToClose = (r: Row) => (r.open || r.ct === null ? null : (r.ct - r.t) / DAY);

/** Days-to-close of every closed row. In: rows. Out: number[]. */
const closedDurations = (rows: Row[]) => rows.map(daysToClose).filter((d): d is number => d !== null);

/** Histogram of closing times. In: days list. Out: one bar per bucket, fast = teal, slow = rose. */
const closeTimeBuckets = (days: number[]): BarItem[] =>
  CLOSE_BUCKETS.map((b) => ({ label: b.label, tone: b.tone, value: days.filter((d) => d > b.min && d <= b.max).length }));

/** Median days to close per problem (needs 3+ closed cases). In: rows. Out: top 7 bars, value = days. */
function slowestProblems(rows: Row[]): BarItem[] {
  const closed = rows.filter((r) => daysToClose(r) !== null);
  const byProblem = d3.rollup(closed, (g) => ({ n: g.length, median: d3.median(g, (r) => daysToClose(r)!) ?? 0 }), (r) => r.issue ?? "Other");
  return Array.from(byProblem, ([label, s]) => ({ label, ...s }))
    .filter((p) => p.n >= 3)
    .map((p) => ({ label: p.label, value: Math.round(p.median) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 7);
}

/** Counts rows per category. In: rows, key picker (undefined = skip). Out: items, biggest first. */
function countBy(rows: Row[], keyOf: (r: Row) => string | undefined): BarItem[] {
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

/** Violations on the 14 busiest floors, in building order. In: rows. Out: column items. */
const floorCounts = (rows: Row[]): BarItem[] =>
  countBy(rows, (r) => r.story)
    .slice(0, 14)
    .sort((a, b) => floorOrder(a.label) - floorOrder(b.label) || a.label.localeCompare(b.label))
    .map((f) => ({ label: FLOOR_NAMES[f.label] ?? f.label, value: f.value }));

/** The 7 apartments with most violations. In: rows. Out: bar items like "Apt 4B". */
const apartmentCounts = (rows: Row[]): BarItem[] =>
  countBy(rows, (r) => r.apt).slice(0, 7).map((a) => ({ label: `Apt ${a.label}`, value: a.value }));

/** Month color: winter blue, spring teal, summer amber, fall rose. In: 0-11. Out: tone. */
const seasonTone = (m: number) => (m === 11 || m <= 1 ? TONE.blue : m <= 4 ? TONE.teal : m <= 7 ? TONE.amber : TONE.rose);

/** Violations per calendar month, all years combined. In: rows. Out: 12 column items. */
const seasonality = (rows: Row[]): BarItem[] =>
  MONTHS.map((label, m) => ({ label, tone: seasonTone(m), value: rows.filter((r) => new Date(r.t).getMonth() === m).length }));

/** How many different years each problem appeared in (chronic = high). In: rows. Out: top 8, value = years. */
function recurringProblems(rows: Row[]): BarItem[] {
  const years = d3.rollup(rows, (g) => new Set(g.map((r) => new Date(r.t).getFullYear())).size, (r) => r.issue ?? "Other");
  return Array.from(years, ([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 8);
}

/** Numbers for the stat cards. In: rows, now. Out: totals, open counts, median days to close. */
function summarize(rows: Row[], now: Date) {
  const open = rows.filter((r) => r.open);
  return {
    total: rows.length,
    open: open.length,
    openRentImpairing: open.filter((r) => r.rent).length,
    openOverOneYear: open.filter((r) => r.t < +now - 365 * DAY).length,
    medianDaysToClose: d3.median(closedDurations(rows)),
  };
}

/* ---------- Chart pieces (draw only, no math) ---------- */
const GRID = "rgba(255,255,255,0.06)";
const AXIS = "rgba(255,255,255,0.35)";
const H = 230;
const M = { top: 12, right: 12, bottom: 26, left: 34 };
const truncate = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1) + "…" : text);

/** Measures an element's width so charts fill it. Out: [ref to attach, width in px]. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([e]) => setWidth(Math.max(280, e.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Chart sizes inside the margins. Out: ref, full width, drawable width and height. */
function useChartBox() {
  const [ref, width] = useWidth();
  return { ref, width, iw: width - M.left - M.right, ih: H - M.top - M.bottom };
}

/** Print every Nth x label so they never overlap. In: label count, pixels, pixels per label. */
const labelStep = (count: number, px: number, perLabel: number) => Math.ceil(count / Math.max(2, Math.floor(px / perLabel)));

/** Row of toggle buttons, one active. In: value, options {v,t}, onChange, label. */
function Segmented<T extends string | number>({ value, options, onChange, label }: {
  value: T; options: { v: T; t: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
      {options.map((o) => (
        <button key={String(o.v)} type="button" aria-pressed={value === o.v} onClick={() => onChange(o.v)}
          className={`rounded-md px-3 py-1.5 text-xs transition-colors ${value === o.v ? "bg-white text-[#060608]" : "text-white/50 hover:text-white"}`}>
          {o.t}
        </button>
      ))}
    </div>
  );
}

/** Dark card with a title, optional note and content. */
function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
      <h3 className="text-[15px] font-medium text-white">{title}</h3>
      {note && <p className="mt-1 text-xs text-white/40">{note}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** Small card with one big number. */
function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <p className="text-xs text-white/40">{label}</p>
      <p className="mt-2 text-3xl font-light text-white">{typeof value === "number" ? value.toLocaleString() : value}</p>
      {sub && <p className="mt-1 text-xs text-white/35">{sub}</p>}
    </div>
  );
}

const Empty = ({ text }: { text: string }) => <p className="py-8 text-sm text-white/35">{text}</p>;

/** Horizontal grid lines with number labels. In: y scale, line length. */
function YGrid({ scale, width }: { scale: d3.ScaleLinear<number, number>; width: number }) {
  return (
    <>
      {scale.ticks(4).map((t) => (
        <g key={t} transform={`translate(0,${scale(t)})`}>
          <line x2={width} stroke={GRID} />
          <text x={-10} dy="0.32em" textAnchor="end" fontSize={10} fill={AXIS}>{t}</text>
        </g>
      ))}
    </>
  );
}

/** Hover box. In: x position, title, rows {color, name, value}. */
function Tooltip({ left, title, rows }: { left: number; title: string; rows: { color: string; name: string; value: number }[] }) {
  return (
    <div className="pointer-events-none absolute top-2 rounded-lg border border-white/10 bg-[#111116] px-3 py-2 text-xs shadow-xl shadow-black/40" style={{ left }}>
      <p className="text-white/50">{title}</p>
      {rows.map((r) => (
        <p key={r.name} className="mt-1 flex items-center gap-2 text-white/80">
          <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />
          {r.name}<span className="ml-auto pl-4 text-white">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

/** Smooth line chart with soft fill and hover. In: points, color, name (for tooltip), axis + tooltip date formats. */
function LineChart({ points, color, name, labelFormat, tooltipFormat }: {
  points: TimePoint[]; color: string; name: string; labelFormat: string; tooltipFormat: string;
}) {
  const { ref, width, iw, ih } = useChartBox();
  const [hover, setHover] = useState<number | null>(null);
  const dates = points.map((p) => p.date);
  const x = d3.scaleTime().domain(dates.length > 1 ? [dates[0], dates[dates.length - 1]] : [dates[0], d3.timeMonth.offset(dates[0], 1)]).range([0, iw]);
  const y = d3.scaleLinear().domain([0, Math.max(d3.max(points, (p) => p.count) ?? 1, 1)]).nice().range([ih, 0]);
  const line = d3.line<TimePoint>().x((p) => x(p.date)).y((p) => y(p.count)).curve(d3.curveMonotoneX);
  const area = d3.area<TimePoint>().x((p) => x(p.date)).y0(ih).y1((p) => y(p.count)).curve(d3.curveMonotoneX);
  const step = labelStep(dates.length, iw, 64);
  const formatLabel = d3.timeFormat(labelFormat);
  const fillId = `fill-${name}`;

  return (
    <div ref={ref} className="relative">
      <svg width={width} height={H} role="img">
        <defs>
          <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.18} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <g transform={`translate(${M.left},${M.top})`}>
          <YGrid scale={y} width={iw} />
          {dates.map((d, i) => i % step === 0 && (
            <text key={+d} x={x(d)} y={ih + 18} textAnchor="middle" fontSize={10} fill={AXIS}>{formatLabel(d)}</text>
          ))}
          <path d={area(points) ?? ""} fill={`url(#${fillId})`} />
          <path d={line(points) ?? ""} fill="none" stroke={color} strokeWidth={1.75} />
          {hover !== null && (
            <g>
              <line x1={x(dates[hover])} x2={x(dates[hover])} y1={0} y2={ih} stroke="rgba(255,255,255,0.2)" />
              <circle cx={x(dates[hover])} cy={y(points[hover].count)} r={3.5} fill="#060608" stroke={color} strokeWidth={1.75} />
            </g>
          )}
          <rect width={iw} height={ih} fill="transparent" onPointerLeave={() => setHover(null)}
            onPointerMove={(e) => setHover(d3.bisector((d: Date) => d).center(dates, x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)))} />
        </g>
      </svg>
      {hover !== null && (
        <Tooltip left={Math.min(Math.max(M.left + x(dates[hover]) + 12, 0), width - 140)} title={d3.timeFormat(tooltipFormat)(dates[hover])}
          rows={[{ color, name, value: points[hover].count }]} />
      )}
    </div>
  );
}

/** Vertical columns with bold value on top, label below. In: items (item.tone overrides tone), default tone. */
function ColumnChart({ items, tone = TONE.white }: { items: BarItem[]; tone?: string }) {
  const [ref, width] = useWidth();
  const m = { top: 18, bottom: 28 };
  const ih = 210 - m.top - m.bottom;
  const x = d3.scaleBand<string>().domain(items.map((d) => d.label)).range([0, width]).padding(0.25);
  const y = d3.scaleLinear().domain([0, d3.max(items, (d) => d.value) || 1]).range([ih, 0]);
  const maxChars = Math.max(3, Math.floor(x.step() / 6.5));

  return (
    <div ref={ref}>
      {items.length === 0 ? <Empty text="No records for these filters." /> : (
        <svg width={width} height={210} role="img">
          <g transform={`translate(0,${m.top})`}>
            <line x2={width} y1={ih} y2={ih} stroke={GRID} />
            {items.map((d) => {
              const cx = (x(d.label) ?? 0) + x.bandwidth() / 2;
              return (
                <g key={d.label}>
                  <rect x={x(d.label)} width={x.bandwidth()} y={y(d.value)} height={ih - y(d.value)} rx={3} fill={rgba(d.tone ?? tone, 0.55)}>
                    <title>{`${d.label}: ${d.value}`}</title>
                  </rect>
                  <text x={cx} y={y(d.value) - 6} textAnchor="middle" fontSize={11} fontWeight={700} fill="rgba(255,255,255,0.9)">{d.value}</text>
                  <text x={cx} y={ih + 17} textAnchor="middle" fontSize={10} fill={AXIS}>{truncate(d.label, maxChars)}</text>
                </g>
              );
            })}
          </g>
        </svg>
      )}
    </div>
  );
}

/** Horizontal bars, bold label inside the bar, value on the right.
 *  In: items, tone, optional unit ("days"), optional onSelect (rows become clickable) and active label. */
function BarChart({ items, tone = TONE.white, unit, onSelect, active }: {
  items: BarItem[]; tone?: string; unit?: string; onSelect?: (label: string) => void; active?: string | null;
}) {
  const [ref, width] = useWidth();
  const rowH = 40, barH = 30, top = (rowH - barH) / 2;
  const track = Math.max(width - (unit ? 76 : 36), 10);
  const x = d3.scaleLinear().domain([0, d3.max(items, (d) => d.value) || 1]).range([0, track]);
  const outline = { stroke: "rgba(6,6,8,0.6)", strokeWidth: 3, paintOrder: "stroke" as const }; // keeps white text readable

  return (
    <div ref={ref}>
      {items.length === 0 ? <Empty text="No records for these filters." /> : (
        <svg width={width} height={items.length * rowH} role="img">
          {items.map((d, i) => (
            <g key={d.label} transform={`translate(0,${i * rowH})`} onClick={onSelect && (() => onSelect(d.label))}
              style={{ cursor: onSelect ? "pointer" : "default" }} opacity={active && active !== d.label ? 0.4 : 1}>
              <rect y={top} width={track} height={barH} rx={6} fill="rgba(255,255,255,0.04)" />
              <rect y={top} width={Math.max(x(d.value), d.value ? 4 : 0)} height={barH} rx={6} fill={rgba(tone, 0.45)} />
              <text x={12} y={rowH / 2} dy="0.35em" fontSize={12.5} fontWeight={700} fill="#fff" {...outline}>
                {truncate(d.label, Math.max(6, Math.floor((track - 24) / 7.4)))}<title>{d.label}</title>
              </text>
              <text x={width} y={rowH / 2} dy="0.35em" textAnchor="end" fontSize={12.5} fontWeight={700} fill="#fff">{d.value}{unit ? ` ${unit}` : ""}</text>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

/* ---------- Views ---------- */

/** HPD (housing) page: summary sentence, stat cards, all charts.
 *  In: base = filtered rows, hpd = base narrowed to the clicked problem, range, now, oldest record time, clicked problem + setter. */
function HpdView({ base, hpd, range, now, firstTime, issue, onIssue }: {
  base: Row[]; hpd: Row[]; range: Range; now: Date; firstTime: number; issue: string | null; onIssue: (v: string | null) => void;
}) {
  if (base.length === 0) return <Panel title="No HPD violations"><Empty text="Nothing matches these filters. Try All time or turn some filters off." /></Panel>;

  const stats = summarize(hpd, now);
  const periods = buildPeriods(range, now, firstTime, range === 12 ? "month" : "year");
  const problems = countBy(base, (r) => r.issue ?? "Other").slice(0, 9);
  const floors = floorCounts(hpd);
  const apartments = apartmentCounts(hpd);
  const slowest = slowestProblems(hpd);
  const topProblem = problems[0];
  const busiestFloor = d3.greatest(floors, (f) => f.value);
  const dates = { labelFormat: periods.labelFormat, tooltipFormat: periods.tooltipFormat };

  return (
    <div className="space-y-6">
      <p className="text-sm leading-relaxed text-white/55">
        {stats.total.toLocaleString()} violations, {stats.open.toLocaleString()} still open.
        {topProblem && <> Most common problem: <span className="text-white">{topProblem.label}</span> ({percent(topProblem.value, base.length)}%).</>}
        {busiestFloor && <> Most violations on floor <span className="text-white">{busiestFloor.label}</span>.</>}
      </p>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <Stat label="Violations" value={stats.total} />
        <Stat label="Open now" value={stats.open} sub={`${percent(stats.open, stats.total)}% of total`} />
        <Stat label="Open rent-impairing" value={stats.openRentImpairing} />
        <Stat label="Open over 1 year" value={stats.openOverOneYear} sub="Long-standing problems" />
        <Stat label="Median time to close" value={stats.medianDaysToClose === undefined ? "—" : formatDuration(stats.medianDaysToClose)} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
       <Panel title="Violations issued" note="Per year · Last 5 years">
  <ColumnChart
    items={countPerPeriod(
      hpd.filter((r) => r.t >= +d3.timeYear.offset(d3.timeYear.floor(now), -4)),
      buildPeriods(60, now, firstTime, "year")
    ).map((p) => ({
      label: d3.timeFormat("%Y")(p.date),
      value: p.count,
    }))}
    tone={TONE.blue}
  />
</Panel>
        <Panel title="Open violations over time" note="How many were unresolved at the end of each period (close dates are approximate)">
          <LineChart points={openBacklog(hpd, periods, now)} color={rgb(TONE.amber)} name="Open" {...dates} />
        </Panel>
        <Panel title="What is wrong" note="Number of violations per problem type. Click a row to filter everything else by that problem.">
          <BarChart items={problems} tone={TONE.teal} active={issue} onSelect={(label) => onIssue(issue === label ? null : label)} />
        </Panel>
        <Panel title="Where in the building" note="Violations by floor">
          <ColumnChart items={floors} tone={TONE.violet} />
        </Panel>
        <Panel title="Seasonality" note="Violations by calendar month, all years combined. Shows when problems like heat spike.">
          <ColumnChart items={seasonality(hpd)} />
        </Panel>
        <Panel title="Recurring problems" note="Number of different years each problem showed up in. Long bars mean chronic issues.">
          <BarChart items={recurringProblems(hpd)} tone={TONE.rose} unit="yrs" />
        </Panel>
        <Panel title="How fast violations close" note="Time from inspection to the closing status, closed violations only">
          <ColumnChart items={closeTimeBuckets(closedDurations(hpd))} />
        </Panel>
        <Panel title="Slowest problems to fix" note="Median number of days from inspection to close, by problem (at least 3 closed cases)">
          {slowest.length ? <BarChart items={slowest} tone={TONE.amber} unit="days" /> : <Empty text="Not enough closed violations yet." />}
        </Panel>
      </div>

      <Panel title="Apartments with the most violations" note="Number of violations per apartment">
        {apartments.length ? <BarChart items={apartments} tone={TONE.blue} /> : <Empty text="No apartment-level records." />}
      </Panel>
    </div>
  );
}

/** DOB (buildings dept) page: stat cards, monthly timeline, breakdown by type. In: rows, range, now. */
function DobView({ rows, range, now }: { rows: Row[]; range: Range; now: Date }) {
  if (rows.length === 0) return <Panel title="No DOB violations"><Empty text="Nothing matches these filters. Try All time." /></Panel>;

  const periods = buildPeriods(range, now, d3.min(rows, (r) => r.t) ?? +now, "month");
  const types = countBy(rows, (r) => r.category).slice(0, 8);
  const latest = d3.max(rows, (r) => r.t);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Violations" value={rows.length} />
        <Stat label="Open" value={rows.filter((r) => r.open).length} />
        <Stat label="Most common" value={types[0]?.label ?? "—"} />
        <Stat label="Latest issued" value={latest ? d3.timeFormat("%b %Y")(new Date(latest)) : "—"} />
      </div>
      <Panel title="DOB violations over time" note="Per month by date issued">
        <LineChart points={countPerPeriod(rows, periods)} color={rgb(TONE.blue)} name="DOB" labelFormat={periods.labelFormat} tooltipFormat={periods.tooltipFormat} />
      </Panel>
      <Panel title="DOB by type" note="Number of violations per type">
        <BarChart items={types} tone={TONE.blue} />
      </Panel>
    </div>
  );
}

/** Loads HPD + DOB records for a building. In: bin. Out: status, rows, and which source failed (errors). */
function useBuildingStats(bin: string) {
  const [state, setState] = useState<{
    status: "loading" | "ready" | "error"; rows: Row[];
    errors: Record<View, boolean>;
  }>({ status: "loading", rows: [], errors: { HPD: false, DOB: false } });

  useEffect(() => {
    const controller = new AbortController();
    setState((s) => ({ ...s, status: "loading" }));
    fetch(`/api/building-stats?bin=${encodeURIComponent(bin)}`, { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        setState({ status: "ready", rows: (json.rows as StatRow[]).map(toRow), errors: json.errors });
      })
      .catch(() => { if (!controller.signal.aborted) setState((s) => ({ ...s, status: "error" })); });
    return () => controller.abort();
  }, [bin]);

  return state;
}

/* ---------- Dashboard (exported) ---------- */

/** Dashboard tab for one building. In: bin (7-digit building id from the URL). */
export default function BuildingDashboard({ bin }: { bin: string }) {
  const { status, rows, errors } = useBuildingStats(bin);
  const [view, setView] = useState<View>("HPD");
  const [range, setRange] = useState<Range>(0);
  const [scope, setScope] = useState<Scope>("all");
  const [rentOnly, setRentOnly] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);
  const [now] = useState(() => new Date());

  if (status === "loading") return <p role="status" className="py-10 text-sm text-white/50">Loading statistics...</p>;
  if (status === "error") return <p role="alert" className="py-10 text-sm text-white/70">Could not load statistics for this building. Try again in a moment.</p>;

  // Apply filters step by step: time range -> source -> status -> rent-impairing -> clicked problem.
  const inRange = filterByRange(rows, range, now);
  const hpdInRange = inRange.filter((r) => r.source === "HPD");
  const hpdBase = filterByScope(hpdInRange, scope).filter((r) => !rentOnly || r.rent);
  const hpd = issue ? hpdBase.filter((r) => r.issue === issue) : hpdBase;
  const dob = filterByScope(inRange.filter((r) => r.source === "DOB"), scope);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented<View> label="Data source" value={view} onChange={setView} options={[{ v: "HPD", t: "HPD · housing" }, { v: "DOB", t: "DOB · buildings" }]} />
        <Segmented<Scope> label="Status" value={scope} onChange={setScope} options={[{ v: "all", t: "All" }, { v: "open", t: "Open" }, { v: "closed", t: "Closed" }]} />
        <Segmented<Range> label="Time range" value={range} onChange={setRange} options={[{ v: 12, t: "12 mo" }, { v: 36, t: "3 yrs" }, { v: 60, t: "5 yrs" }, { v: 0, t: "All time" }]} />
      </div>

      {view === "HPD" && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={rentOnly} onClick={() => setRentOnly(!rentOnly)}
            className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${rentOnly ? "border-white bg-white text-[#060608]" : "border-white/10 text-white/50 hover:text-white"}`}>
            Rent-impairing only
          </button>
          {issue && (
            <button type="button" onClick={() => setIssue(null)} className="rounded-lg border border-white/25 bg-white/[0.08] px-3 py-1.5 text-xs text-white">
              {issue} ✕
            </button>
          )}
        </div>
      )}

      {errors[view] && (
        <p role="alert" className="text-xs text-white/50">
          {view} data could not be loaded, so numbers may be incomplete.
        </p>
      )}

      {view === "HPD"
        ? <HpdView base={hpdBase} hpd={hpd} range={range} now={now} firstTime={d3.min(hpdInRange, (r) => r.t) ?? +now} issue={issue} onIssue={setIssue} />
        : <DobView rows={dob} range={range} now={now} />}
    </div>
  );
}