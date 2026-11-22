"use client";

/**
 * Full-screen NYC violation map (MapLibre + the CARTO dark-matter vector style, same setup as the DJI project).
 * MapLibre is loaded from a CDN <script> at runtime, so it never goes through the Next.js bundler (which breaks its web worker).
 *  - Each zip is a glowing circle (size = violations, color = selected metric) inside its boundary.
 *  - Hover a zone to preview it, click to pin it. Search flies to a zip.
 *  - The map fills the whole screen. Everything else lives in one compact dock at the bottom:
 *    filters (search, color mode, subway toggle, legend) and, above them, the summary / buildings / ranking panels.
 *  - MTA-style transit layer: subway lines in official route colors with white-cased stations (NYC Open Data).
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import type { Map as MapLibreMap, GeoJSONSource } from "maplibre-gl";
import type { ZipPoint } from "@/app/api/zip-map/route";
import type { SafeBuilding } from "@/app/api/zip-buildings/route";

/* ---------- MapLibre loader (CDN, bypasses the bundler) ---------- */
const MAPLIBRE_VERSION = "5.7.3";
type MapLibreModule = typeof import("maplibre-gl");

function loadMapLibre(): Promise<MapLibreModule> {
  const w = window as unknown as { maplibregl?: MapLibreModule };
  if (w.maplibregl) return Promise.resolve(w.maplibregl);

  if (!document.getElementById("maplibre-css")) {
    const link = document.createElement("link");
    link.id = "maplibre-css";
    link.rel = "stylesheet";
    link.href = `https://cdn.jsdelivr.net/npm/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css`;
    document.head.appendChild(link);
  }

  return new Promise((resolve, reject) => {
    let script = document.getElementById("maplibre-js") as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = "maplibre-js";
      script.src = `https://cdn.jsdelivr.net/npm/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js`;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", () => (w.maplibregl ? resolve(w.maplibregl) : reject(new Error("maplibregl missing"))));
    script.addEventListener("error", () => reject(new Error("MapLibre script failed to load")));
  });
}

/* ---------- Constants ---------- */
const STYLE_URL = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json"; // free dark basemap (CARTO + OpenStreetMap)
const NYC_CENTER: [number, number] = [-73.97, 40.72];
const SEQUENTIAL = ["94,200,180", "150,212,150", "242,178,74", "246,140,95", "251,113,133"]; // low -> high
const DIVERGING = ["94,200,180", "140,215,195", "165,170,180", "246,150,130", "251,113,133"]; // fewer -> more
const TINT = { blue: "170,200,255", amber: "250,205,130", teal: "135,225,205", rose: "252,155,170", violet: "195,175,252" };
const SUBWAY_LINES_URL = "https://data.cityofnewyork.us/api/geospatial/3qz8-muuu?method=export&format=GeoJSON";
const SUBWAY_STATIONS_URL = "https://data.cityofnewyork.us/api/geospatial/arq3-7z49?method=export&format=GeoJSON";
/** Official MTA route colors, keyed by route symbol. */
const MTA_COLORS: Record<string, string> = {
  "1": "#EE352E", "2": "#EE352E", "3": "#EE352E",
  "4": "#00933C", "5": "#00933C", "6": "#00933C",
  "7": "#B933AD",
  A: "#0039A6", C: "#0039A6", E: "#0039A6",
  B: "#FF6319", D: "#FF6319", F: "#FF6319", M: "#FF6319",
  G: "#6CBE45", J: "#996633", Z: "#996633", L: "#A7A9AC",
  N: "#FCCC0A", Q: "#FCCC0A", R: "#FCCC0A", W: "#FCCC0A", S: "#808183",
};
const SUBWAY_LAYERS = ["subway-casing", "subway-line", "subway-stations", "subway-labels"];
const DOCK_PADDING = 290; // px reserved for the bottom dock when flying the camera
const rgba = (tone: string, alpha: number) => `rgba(${tone},${alpha})`;
const glass = "pointer-events-auto rounded-2xl border border-white/10 bg-[#08080b]/75 backdrop-blur-xl";

type Metric = "volume" | "open" | "density" | "change";

/** What each color mode measures. `value` returns null when there is nothing to compare. */
const METRICS: Record<Metric, { label: string; note: string; value: (p: ZipPoint) => number | null; format: (v: number) => string }> = {
  volume: { label: "Volume", note: "Violations, latest 12 months", value: (p) => p.current, format: (v) => Math.round(v).toLocaleString() },
  open: {
    label: "Open share", note: "Share still open (24 months)",
    value: (p) => (p.current + p.previous ? (100 * p.open) / (p.current + p.previous) : 0),
    format: (v) => `${Math.round(v)}%`,
  },
  density: {
    label: "Per sq km", note: "Violations per square kilometer",
    value: (p) => (p.areaKm2 > 0 ? p.current / p.areaKm2 : 0),
    format: (v) => `${Math.round(v).toLocaleString()}/km²`,
  },
  change: {
    label: "Year over year", note: "Change vs the previous 12 months",
    value: (p) => percentChange(p.current, p.previous),
    format: (v) => `${v > 0 ? "+" : ""}${Math.round(v)}%`,
  },
};

/* ---------- Helpers ---------- */

/** Borough name from a zip code. */
function borough(zip: string): string {
  const n = Number(zip);
  if (n >= 10001 && n <= 10282) return "Manhattan";
  if (n >= 10301 && n <= 10314) return "Staten Island";
  if (n >= 10451 && n <= 10475) return "Bronx";
  if (n >= 11201 && n <= 11256) return "Brooklyn";
  if (n >= 11004 && n <= 11697) return "Queens";
  return "";
}

/** Percent change between two periods, or null when there is no earlier period. */
function percentChange(current: number, previous: number): number | null {
  return previous ? (100 * (current - previous)) / previous : null;
}

/**
 * Sorts a value into one of 5 color bins (0 = lowest, 4 = highest).
 * Most metrics use equal-sized groups of zips; year-over-year uses fixed cut points.
 */
function makeBinner(metric: Metric, values: number[]): (value: number | null) => number {
  if (metric === "change") {
    const threshold = d3.scaleThreshold<number, number>().domain([-20, -5, 5, 20]).range([0, 1, 2, 3, 4]);
    return (value) => (value === null ? 2 : threshold(value));
  }
  const quantile = d3.scaleQuantile<number>().domain(values).range([0, 1, 2, 3, 4]);
  return (value) => quantile(value ?? 0);
}

/* ---------- Small UI pieces ---------- */
function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { v: T; t: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-white/10 bg-white/[0.04] p-0.5">
      {options.map((o) => (
        <button key={o.v} type="button" aria-pressed={value === o.v} onClick={() => onChange(o.v)}
          className={`rounded-md px-3 py-1.5 text-xs transition-colors ${value === o.v ? "bg-white text-[#060608]" : "text-white/55 hover:text-white"}`}>
          {o.t}
        </button>
      ))}
    </div>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-xl border px-3 py-2" style={{ background: rgba(tone, 0.06), borderColor: rgba(tone, 0.2) }}>
      <p className="text-[11px] text-white/50">{label}</p>
      <p className="text-lg font-bold leading-tight tracking-tight" style={{ color: rgba(tone, 1) }}>{value}</p>
    </div>
  );
}

type BuildingsState = { status: "idle" | "loading" | "ready" | "error"; items: SafeBuilding[] };

/** Panel 1: stats for the active zip, or the whole city when nothing is selected. */
function SummaryPanel({ points, active, rank }: { points: ZipPoint[]; active: ZipPoint | null; rank: number }) {
  const sum = (key: "current" | "previous" | "open") => points.reduce((total, p) => total + p[key], 0);
  const source = active ?? { zip: "", current: sum("current"), previous: sum("previous"), open: sum("open"), areaKm2: 0 };
  const change = percentChange(source.current, source.previous);
  const changeTone = change === null ? TINT.violet : change > 0 ? TINT.rose : TINT.teal;
  const density = active && active.areaKm2 > 0 ? active.current / active.areaKm2 : 0;

  return (
    <section className={`${glass} p-3`}>
      <p className="text-xs font-medium tracking-wide text-white/50">{active ? borough(active.zip) || "New York City" : "Citywide"}</p>
      <h2 className="mt-0.5 text-2xl font-light text-white">
        {active ? <><span className="italic text-white/60">Zip</span> {active.zip}</> : "New York City"}
      </h2>
      <p className="mt-1 text-xs text-white/40">
        {active ? `#${rank} of ${points.length} zip codes by violations` : `${points.length} zip codes. Hover a zone to preview it.`}
      </p>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <MiniStat tone={TINT.blue} label="Violations (12 mo)" value={source.current.toLocaleString()} />
        <MiniStat tone={changeTone} label="vs previous year" value={change === null ? "N/A" : METRICS.change.format(change)} />
        <MiniStat tone={TINT.amber} label="Open (24 mo)" value={source.open.toLocaleString()} />
        {active
          ? <MiniStat tone={TINT.violet} label="Per sq km" value={Math.round(density).toLocaleString()} />
          : <MiniStat tone={TINT.violet} label="Zip codes" value={points.length.toLocaleString()} />}
      </div>
      {active && (
        <Link href={`/area/${active.zip}`} className="mt-2.5 inline-block text-xs text-white/60 transition-colors hover:text-white">
          Open full zip dashboard →
        </Link>
      )}
    </section>
  );
}

/** Panel 2: the 5 safest buildings of the active zip. */
function BuildingsPanel({ zip, buildings }: { zip: string | null; buildings: BuildingsState }) {
  return (
    <section className={`${glass} p-3`}>
      <h3 className="text-[15px] font-medium text-white">Top 5 safest buildings</h3>
      {!zip && <p className="mt-3 text-sm leading-6 text-white/40">Hover over or pin a zip code to see its safest buildings.</p>}
      {zip && buildings.status === "loading" && (
        <div className="mt-3 space-y-2">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-8 animate-pulse rounded-md bg-white/[0.06]" />)}</div>
      )}
      {zip && buildings.status === "error" && <p className="mt-3 text-sm text-white/40">Could not load buildings for this zip.</p>}
      {zip && buildings.status === "ready" && buildings.items.length === 0 && <p className="mt-3 text-sm text-white/40">No building records found.</p>}
      {zip && buildings.status === "ready" && (
        <ul className="mt-2 divide-y divide-white/[0.06]">
          {buildings.items.map((b) => (
            <li key={b.bin}>
              <Link href={`/details?${new URLSearchParams({ bin: b.bin, address: `${b.address}, New York, NY ${zip}` })}`}
                className="block rounded-lg px-2 py-1.5 transition-colors hover:bg-white/[0.05]">
                <p className="truncate text-sm text-white/85">{b.address}</p>
                <p className="text-xs text-white/40">
                  {b.open} open · {b.total} {b.total === 1 ? "record" : "records"}
                  {b.last && ` · last ${new Date(b.last).toLocaleDateString("en-US", { month: "short", year: "numeric" })}`}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[11px] leading-4 text-white/30">Fewest open violations among buildings with an HPD record in the last 3 years.</p>
    </section>
  );
}

/** Panel 3: the 5 highest or lowest zips for the selected metric. Click one to fly there. */
function RankPanel({ points, metric, onPick }: { points: ZipPoint[]; metric: Metric; onPick: (zip: string) => void }) {
  const [lowest, setLowest] = useState(false);
  const config = METRICS[metric];

  const ranked = points
    .filter((p) => config.value(p) !== null && (!lowest || p.current >= 10)) // skip tiny zips when looking for the lowest
    .sort((a, b) => (lowest ? 1 : -1) * ((config.value(a) as number) - (config.value(b) as number)))
    .slice(0, 5);

  return (
    <section className={`${glass} p-3`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-medium text-white">{config.label}</h3>
        <Segmented<"high" | "low"> label="Ranking order" value={lowest ? "low" : "high"} onChange={(v) => setLowest(v === "low")}
          options={[{ v: "high", t: "Highest" }, { v: "low", t: "Lowest" }]} />
      </div>
      <p className="mt-1 text-xs text-white/40">{config.note}</p>
      <ul className="mt-2 divide-y divide-white/[0.06]">
        {ranked.map((p, i) => (
          <li key={p.zip}>
            <button type="button" onClick={() => onPick(p.zip)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/[0.05]">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/10 text-[10px] text-white/50">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-white/85">{p.zip}</span>
                <span className="block text-xs text-white/40">{borough(p.zip)}</span>
              </span>
              <span className="text-sm font-semibold tabular-nums text-white">{config.format(config.value(p) as number)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- The map ---------- */
export default function ZipHeatMap() {
  const [points, setPoints] = useState<ZipPoint[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [metric, setMetric] = useState<Metric>("volume");
  const [hoverZip, setHoverZip] = useState<string | null>(null);
  const [pinnedZip, setPinnedZip] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [searchError, setSearchError] = useState("");
  const [panelsOpen, setPanelsOpen] = useState(true);
  const [mapError, setMapError] = useState(false);
  const [showTransit, setShowTransit] = useState(true);
  const [transitReady, setTransitReady] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [shapesReady, setShapesReady] = useState(false);
  const [buildings, setBuildings] = useState<BuildingsState>({ status: "idle", items: [] });

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const buildingsCache = useRef(new Map<string, SafeBuilding[]>());

  const config = METRICS[metric];
  const palette = metric === "change" ? DIVERGING : SEQUENTIAL;
  const activeZip = hoverZip ?? pinnedZip;
  const active = points.find((p) => p.zip === activeZip) ?? null;

  /* ----- derived: color bin and circle size for every zip ----- */
  const styled = useMemo(() => {
    const binOf = makeBinner(metric, points.map((p) => METRICS[metric].value(p)).filter((v): v is number => v !== null));
    const radiusOf = d3.scaleSqrt().domain([0, d3.max(points, (p) => p.current) || 1]).range([5, 24]);
    const colors = metric === "change" ? DIVERGING : SEQUENTIAL;
    return points.map((p) => ({ point: p, color: `rgb(${colors[binOf(METRICS[metric].value(p))]})`, radius: radiusOf(p.current) }));
  }, [points, metric]);

  const rankOf = useMemo(() => new Map([...points].sort((a, b) => b.current - a.current).map((p, i) => [p.zip, i + 1] as [string, number])), [points]);
  const suggestions = query.trim().length >= 2 ? points.filter((p) => p.zip.startsWith(query.trim())).slice(0, 6) : [];

  /* ----- load zip statistics ----- */
  useEffect(() => {
    fetch("/api/zip-map")
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        setPoints(json.points);
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
  }, []);

  /* ----- create the map once ----- */
  useEffect(() => {
    let map: MapLibreMap | undefined;
    let cancelled = false;

    (async () => {
      let maplibregl: MapLibreModule;
      try {
        maplibregl = await loadMapLibre();
      } catch {
        if (!cancelled) setMapError(true);
        return;
      }
      if (cancelled || !containerRef.current) return;

      map = new maplibregl.Map({
        container: containerRef.current, style: STYLE_URL, center: NYC_CENTER,
        zoom: window.innerWidth < 640 ? 9.3 : 10.2, minZoom: 8.5, maxZoom: 16,
        maxBounds: [[-74.6, 40.35], [-73.35, 41.05]], attributionControl: false,
      });
      map.addControl(new maplibregl.AttributionControl({ compact: true }), "top-right");
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      // keep the controls below the site's navbar
      const controls = containerRef.current.querySelector<HTMLElement>(".maplibregl-ctrl-top-right");
      if (controls) controls.style.marginTop = "5.5rem";

      const m = map;
      m.on("load", () => {
        // data: one point per zip (filled in below)
        m.addSource("zip-points", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({ id: "zip-glow", type: "circle", source: "zip-points", paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, ["*", ["get", "r"], 1.6], 13, ["*", ["get", "r"], 4]],
          "circle-color": ["get", "color"], "circle-blur": 0.9,
          "circle-opacity": ["interpolate", ["linear"], ["zoom"], 9, 0.45, 13, 0.1],
        } });
        m.addLayer({ id: "zip-dot", type: "circle", source: "zip-points", paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 2.5, 13, 5],
          "circle-color": ["get", "color"], "circle-stroke-color": "rgba(0,0,0,0.6)", "circle-stroke-width": 1,
        } });
        m.addLayer({ id: "zip-ring", type: "circle", source: "zip-points", filter: ["==", ["get", "zip"], ""], paint: {
          "circle-radius": ["+", ["get", "r"], 6], "circle-opacity": 0, "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.5,
        } });
        m.addLayer({ id: "zip-hit", type: "circle", source: "zip-points", paint: { "circle-radius": ["max", 14, ["get", "r"]], "circle-opacity": 0 } });

        // hover and click: find the zip under the cursor (zone fill if loaded, otherwise the circle)
        const zipAt = (point: { x: number; y: number }) => {
          const layers = ["zip-hit", "zip-fill"].filter((id) => m.getLayer(id));
          const props = m.queryRenderedFeatures([point.x, point.y], { layers })[0]?.properties;
          return (props?.zip ?? props?.zcta5 ?? null) as string | null;
        };
        m.on("mousemove", (e) => {
          const zip = zipAt(e.point);
          m.getCanvas().style.cursor = zip ? "pointer" : "";
          setHoverZip(zip);
        });
        m.getCanvas().addEventListener("mouseleave", () => setHoverZip(null));
        m.on("click", (e) => {
          const zip = zipAt(e.point);
          setPinnedZip((previous) => (zip && zip !== previous ? zip : null));
        });

        setMapReady(true);
      });
      mapRef.current = m;
    })();

    return () => { cancelled = true; map?.remove(); mapRef.current = null; };
  }, []);

  /* ----- zip boundaries (optional: the map still works without them) ----- */
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;

    fetch("/api/zip-shapes")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((shapes) => {
        if (!mapRef.current || mapRef.current.getSource("zip-shapes")) return;
        const m = mapRef.current;
        m.addSource("zip-shapes", { type: "geojson", data: shapes });
        m.addLayer({ id: "zip-fill", type: "fill", source: "zip-shapes", paint: { "fill-color": "rgba(0,0,0,0)", "fill-opacity": 0.16 } }, "zip-glow");
        m.addLayer({ id: "zip-line", type: "line", source: "zip-shapes", paint: { "line-color": "rgba(255,255,255,0.16)", "line-width": 0.7 } }, "zip-glow");
        m.addLayer({ id: "zip-active", type: "line", source: "zip-shapes", filter: ["==", ["get", "zcta5"], ""], paint: { "line-color": "#ffffff", "line-width": 1.8 } }, "zip-glow");
        setShapesReady(true);
      })
      .catch(() => {});
  }, [mapReady]);

  /* ----- MTA-style subway layer (optional: the map still works if the request fails) ----- */
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    let cancelled = false;

    const load = (url: string) => fetch(url).then((res) => (res.ok ? res.json() : Promise.reject()));
    Promise.all([load(SUBWAY_LINES_URL), load(SUBWAY_STATIONS_URL)])
      .then(([lines, stations]) => {
        const m = mapRef.current;
        if (cancelled || !m || m.getSource("subway-lines")) return;

        // color every segment by its route symbol (e.g. "A-C-E" -> A -> blue)
        for (const f of lines.features ?? []) {
          const symbol = String(f.properties?.rt_symbol ?? f.properties?.name ?? "").trim().charAt(0).toUpperCase();
          f.properties = { ...f.properties, color: MTA_COLORS[symbol] ?? "#9aa0a6" };
        }

        const before = "zip-hit";
        m.addSource("subway-lines", { type: "geojson", data: lines });
        m.addSource("subway-stations", { type: "geojson", data: stations });
        m.addLayer({ id: "subway-casing", type: "line", source: "subway-lines", layout: { "line-cap": "round", "line-join": "round" }, paint: {
          "line-color": "rgba(6,6,8,0.9)",
          "line-width": ["interpolate", ["linear"], ["zoom"], 9, 2.4, 12, 5.5, 15, 11],
        } }, before);
        m.addLayer({ id: "subway-line", type: "line", source: "subway-lines", layout: { "line-cap": "round", "line-join": "round" }, paint: {
          "line-color": ["get", "color"],
          "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1.2, 12, 3.2, 15, 7],
        } }, before);
        m.addLayer({ id: "subway-stations", type: "circle", source: "subway-stations", minzoom: 11, paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 1.8, 14, 4, 16, 6],
          "circle-color": "#ffffff", "circle-stroke-color": "#060608", "circle-stroke-width": 1.4,
        } }, before);
        m.addLayer({ id: "subway-labels", type: "symbol", source: "subway-stations", minzoom: 13.2, layout: {
          "text-field": ["get", "name"], "text-font": ["Montserrat Regular"], "text-size": 11,
          "text-offset": [0, 0.9], "text-anchor": "top", "text-optional": true,
        }, paint: { "text-color": "#ffffff", "text-halo-color": "#060608", "text-halo-width": 1.6 } }, before);
        setTransitReady(true);
      })
      .catch(() => {});

    return () => { cancelled = true; };
  }, [mapReady]);

  /* ----- show / hide the subway layer ----- */
  useEffect(() => {
    const map = mapRef.current;
    if (!transitReady || !map) return;
    for (const id of SUBWAY_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", showTransit ? "visible" : "none");
  }, [transitReady, showTransit]);

  /* ----- push colors and sizes to the map when data or metric changes ----- */
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !styled.length) return;

    (map.getSource("zip-points") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: styled.map(({ point, color, radius }) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [point.lon, point.lat] },
        properties: { zip: point.zip, color, r: radius },
      })),
    });

    if (shapesReady) {
      const fillColor = ["match", ["get", "zcta5"], ...styled.flatMap(({ point, color }) => [point.zip, color]), "rgba(0,0,0,0)"];
      map.setPaintProperty("zip-fill", "fill-color", fillColor as never);
    }
  }, [mapReady, shapesReady, styled]);

  /* ----- highlight the active zip ----- */
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    map.setFilter("zip-ring", ["==", ["get", "zip"], activeZip ?? ""]);
    if (shapesReady) map.setFilter("zip-active", ["==", ["get", "zcta5"], activeZip ?? ""]);
  }, [mapReady, shapesReady, activeZip]);

  /* ----- load the safest buildings for the active zip (short delay, so quick mouse passes do nothing) ----- */
  useEffect(() => {
    if (!activeZip) return setBuildings({ status: "idle", items: [] });

    const cached = buildingsCache.current.get(activeZip);
    if (cached) return setBuildings({ status: "ready", items: cached });

    setBuildings({ status: "loading", items: [] });
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/zip-buildings?zip=${activeZip}`, { signal: controller.signal });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        buildingsCache.current.set(activeZip, json.buildings);
        setBuildings({ status: "ready", items: json.buildings });
      } catch {
        if (!controller.signal.aborted) setBuildings({ status: "error", items: [] });
      }
    }, 250);

    return () => { clearTimeout(timer); controller.abort(); };
  }, [activeZip]);

  /* ----- actions ----- */

  /** Pins a zip and flies the camera to it (leaving room for the bottom panels). */
  function focusZip(zip: string) {
    const target = points.find((p) => p.zip === zip);
    if (!target || !mapRef.current) return;
    setPinnedZip(zip);
    mapRef.current.flyTo({
      center: [target.lon, target.lat], zoom: 12.4, duration: 900,
      padding: { top: 80, bottom: panelsOpen ? DOCK_PADDING : 90, left: 0, right: 0 },
    });
  }

  function handleSearch(event: React.FormEvent) {
    event.preventDefault();
    const zip = query.trim();
    if (points.some((p) => p.zip === zip)) {
      setSearchError("");
      focusZip(zip);
    } else {
      setSearchError(/^\d{5}$/.test(zip) ? "No data for that zip code." : "Enter a 5-digit NYC zip code.");
    }
  }

  function resetView() {
    setPinnedZip(null);
    mapRef.current?.flyTo({ center: NYC_CENTER, zoom: window.innerWidth < 640 ? 9.3 : 10.2, duration: 800, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
  }

  const legendValues = points.map((p) => config.value(p)).filter((v): v is number => v !== null);

  return (
    <div className="fixed inset-0">
      <div ref={containerRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />

      {(status !== "ready" || mapError) && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <p role={status === "error" || mapError ? "alert" : "status"} className={`${glass} px-4 py-2 text-sm text-white/70`}>
            {mapError ? "Could not load the map library (blocked CDN?)." : status === "error" ? "Could not load the map data. Try again in a moment." : "Loading map..."}
          </p>
        </div>
      )}

      {/* bottom dock: panels on top, filters on the bottom edge. The rest of the screen is pure map. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col gap-2 p-2 sm:p-4">
        {panelsOpen && (
          <div className="grid max-h-[32vh] gap-2 overflow-y-auto md:grid-cols-3 md:overflow-visible">
            <SummaryPanel points={points} active={active} rank={active ? rankOf.get(active.zip) ?? 0 : 0} />
            <BuildingsPanel zip={activeZip} buildings={buildings} />
            <RankPanel points={points} metric={metric} onPick={focusZip} />
          </div>
        )}

        <div className={`${glass} flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2`}>
          <form onSubmit={handleSearch} className="relative">
            <div className="flex gap-2">
              <input value={query} onChange={(e) => { setQuery(e.target.value); setSearchError(""); }}
                placeholder="Search zip, e.g. 10025" inputMode="numeric" autoComplete="off" aria-label="Search zip code"
                className="w-40 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-sm text-white outline-none placeholder:text-white/30 focus:border-white/25" />
              <button type="submit" className="rounded-lg bg-white px-3.5 py-1.5 text-sm font-medium text-[#060608] transition-opacity hover:opacity-90">Go</button>
            </div>
            {searchError && <p className="absolute bottom-full mb-1.5 whitespace-nowrap text-xs text-rose-300/90">{searchError}</p>}
            {suggestions.length > 0 && (
              <ul className="absolute bottom-full z-20 mb-1 w-40 overflow-hidden rounded-lg border border-white/10 bg-[#111116] shadow-xl shadow-black/40">
                {suggestions.map((p) => (
                  <li key={p.zip}>
                    <button type="button" onClick={() => { setQuery(p.zip); setSearchError(""); focusZip(p.zip); }}
                      className="flex w-full justify-between px-3 py-2 text-left text-sm text-white/80 hover:bg-white/[0.06]">
                      {p.zip}<span className="text-xs text-white/35">{borough(p.zip)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>

          <Segmented<Metric> label="Color by" value={metric} onChange={setMetric}
            options={(Object.keys(METRICS) as Metric[]).map((m) => ({ v: m, t: METRICS[m].label }))} />

          {/* subway toggle, styled like an MTA route bullet strip */}
          <button type="button" aria-pressed={showTransit} onClick={() => setShowTransit((v) => !v)} disabled={!transitReady}
            className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-white/70 transition-colors hover:text-white disabled:opacity-40">
            <span className="flex gap-0.5">
              {["#EE352E", "#00933C", "#0039A6", "#FF6319", "#FCCC0A"].map((c) => (
                <span key={c} className="h-3.5 w-3.5 rounded-full" style={{ background: c, opacity: showTransit ? 1 : 0.3 }} />
              ))}
            </span>
            Subway
          </button>

          <button type="button" onClick={resetView} className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-white/60 transition-colors hover:text-white">Reset view</button>

          <div className="ml-auto hidden items-center gap-2 text-xs text-white/50 lg:flex">
            <span>{metric === "change" ? "Fewer" : "Lower"}</span>
            <div className="flex gap-1">{palette.map((tone) => <span key={tone} className="h-2 w-5 rounded-sm" style={{ background: rgba(tone, 0.8) }} />)}</div>
            <span>{metric === "change" ? "More" : "Higher"}</span>
            <span className="text-white/30">
              {metric === "change" ? "(−20% … +20%)" : legendValues.length ? `(${config.format(d3.min(legendValues)!)} … ${config.format(d3.max(legendValues)!)})` : ""}
            </span>
          </div>

          <button type="button" onClick={() => setPanelsOpen((open) => !open)}
            className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-white/60 transition-colors hover:text-white lg:ml-0">
            {panelsOpen ? "Hide panels" : "Show panels"}
          </button>
        </div>
      </div>
    </div>
  );
}