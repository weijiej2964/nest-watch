"use client";

import { MapPinned, RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import type { BuildingHeatMapPoint } from "@/app/api/building-heat-map/route";
import { loadHeatMapData } from "./heatMapData";

const MAPLIBRE_VERSION = "5.7.3";
const STYLE_URL = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";
const SUBJECT_COLOR = "#facc15";
const LOW_COLOR = "#5ec8b4";
const HIGH_COLOR = "#fb7185";

type MapLibreModule = typeof import("maplibre-gl");

function loadMapLibre(): Promise<MapLibreModule> {
  const win = window as unknown as { maplibregl?: MapLibreModule };
  if (win.maplibregl) return Promise.resolve(win.maplibregl);

  if (!document.getElementById("building-maplibre-css")) {
    const link = document.createElement("link");
    link.id = "building-maplibre-css";
    link.rel = "stylesheet";
    link.href = `https://cdn.jsdelivr.net/npm/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css`;
    document.head.appendChild(link);
  }

  return new Promise((resolve, reject) => {
    let script = document.getElementById("building-maplibre-js") as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = "building-maplibre-js";
      script.src = `https://cdn.jsdelivr.net/npm/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js`;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", () =>
      win.maplibregl ? resolve(win.maplibregl) : reject(new Error("maplibregl missing")),
    );
    script.addEventListener("error", () => reject(new Error("MapLibre script failed to load")));
  });
}

function popupHtml(point: BuildingHeatMapPoint) {
  const label = point.isSubject ? "This building" : point.address;
  return `<strong>${label}</strong><br>${point.violations.toLocaleString()} HPD violations · ${point.openViolations.toLocaleString()} open`;
}

export default function BuildingHeatMap({ bin, address }: { bin: string; address: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [points, setPoints] = useState<BuildingHeatMapPoint[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    loadHeatMapData(bin, address, attempt > 0)
      .then((data) => {
        if (!active) return;
        if (data.mapFailed) throw new Error("Map data failed to load.");
        setPoints(Array.isArray(data.points) ? data.points : []);
        setStatus("ready");
      })
      .catch(() => {
        if (active) setStatus("error");
      });
    return () => {
      active = false;
    };
  }, [bin, address, attempt]);

  useEffect(() => {
    if (!points.length || !containerRef.current) return;
    let map: MapLibreMap | undefined;
    let cancelled = false;

    (async () => {
      try {
        const maplibregl = await loadMapLibre();
        if (cancelled || !containerRef.current) return;
        const subject = points.find((point) => point.isSubject) ?? points[0];
        const maxViolations = Math.max(...points.map((point) => point.violations), 1);
        const features = points.map((point) => ({
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: [point.lon, point.lat] },
          properties: {
            bin: point.bin,
            address: point.address,
            violations: point.violations,
            openViolations: point.openViolations,
            isSubject: point.isSubject,
            subjectLabel: point.isSubject ? "THIS BUILDING" : "",
            radius: 8 + 18 * Math.sqrt(point.violations / maxViolations),
          },
        }));

        map = new maplibregl.Map({
          container: containerRef.current,
          style: STYLE_URL,
          center: [subject.lon, subject.lat],
          zoom: 13.8,
          minZoom: 11,
          maxZoom: 17,
          maxBounds: [[-74.6, 40.35], [-73.35, 41.05]],
          attributionControl: false,
        });
        map.addControl(new maplibregl.AttributionControl({ compact: true }), "top-right");
        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

        const currentMap = map;
        currentMap.on("load", () => {
          currentMap.addSource("building-points", {
            type: "geojson",
            data: { type: "FeatureCollection", features },
          });
          currentMap.addLayer({
            id: "building-glow",
            type: "circle",
            source: "building-points",
            paint: {
              "circle-radius": ["get", "radius"],
              "circle-color": ["case", ["get", "isSubject"], SUBJECT_COLOR, ["interpolate", ["linear"], ["get", "violations"], 0, LOW_COLOR, maxViolations, HIGH_COLOR]],
              "circle-blur": 0.75,
              "circle-opacity": 0.38,
            },
          });
          currentMap.addLayer({
            id: "building-dot",
            type: "circle",
            source: "building-points",
            paint: {
              "circle-radius": ["max", 4, ["/", ["get", "radius"], 2]],
              "circle-color": ["case", ["get", "isSubject"], SUBJECT_COLOR, ["interpolate", ["linear"], ["get", "violations"], 0, LOW_COLOR, maxViolations, HIGH_COLOR]],
              "circle-stroke-color": "rgba(0,0,0,0.75)",
              "circle-stroke-width": 1,
            },
          });
          currentMap.addLayer({
            id: "building-subject-ring",
            type: "circle",
            source: "building-points",
            filter: ["==", ["get", "isSubject"], true],
            paint: {
              "circle-radius": 16,
              "circle-color": "rgba(250,204,21,0.16)",
              "circle-stroke-color": "#facc15",
              "circle-stroke-width": 3,
            },
          });
          currentMap.addLayer({
            id: "building-subject-core",
            type: "circle",
            source: "building-points",
            filter: ["==", ["get", "isSubject"], true],
            paint: {
              "circle-radius": 7,
              "circle-color": "#facc15",
              "circle-stroke-color": "#111113",
              "circle-stroke-width": 2,
            },
          });
          currentMap.addLayer({
            id: "building-subject-label",
            type: "symbol",
            source: "building-points",
            filter: ["==", ["get", "isSubject"], true],
            layout: {
              "text-field": ["get", "subjectLabel"],
              "text-size": 11,
              "text-offset": [0, 2.15],
              "text-anchor": "top",
              "text-allow-overlap": true,
            },
            paint: {
              "text-color": "#ffffff",
              "text-halo-color": "#111113",
              "text-halo-width": 2,
            },
          });
          currentMap.on("click", "building-dot", (event) => {
            const feature = event.features?.[0];
            if (!feature?.geometry || feature.geometry.type !== "Point") return;
            const coordinates = [...feature.geometry.coordinates] as [number, number];
            const properties = feature.properties ?? {};
            new maplibregl.Popup({ closeButton: true, maxWidth: "260px" })
              .setLngLat(coordinates)
              .setHTML(popupHtml({
                bin: String(properties.bin),
                address: String(properties.address),
                lat: coordinates[1],
                lon: coordinates[0],
                violations: Number(properties.violations),
                openViolations: Number(properties.openViolations),
                isSubject: properties.isSubject === true || properties.isSubject === "true",
              }))
              .addTo(currentMap);
          });
          currentMap.on("mouseenter", "building-dot", () => { currentMap.getCanvas().style.setProperty("cursor", "pointer"); });
          currentMap.on("mouseleave", "building-dot", () => { currentMap.getCanvas().style.setProperty("cursor", ""); });
        });
        mapRef.current = map;
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
    };
  }, [points]);

  return (
    <section className="building-heat-map" aria-labelledby="building-heat-map-title">
      <div className="building-heat-map-heading">
        <div>
          <p className="eyebrow">Neighborhood context</p>
          <h2 id="building-heat-map-title">Violation heat map</h2>
          <p>{address || `BIN ${bin}`} and nearby buildings within 2.5 km.</p>
        </div>
        <MapPinned size={22} aria-hidden="true" />
      </div>
      {status === "loading" && <div className="building-heat-map-state" role="status">Loading nearby violation data...</div>}
      {status === "error" && (
        <div className="building-heat-map-state" role="alert">
          <div className="details-retry">
            <span>Nearby violation data could not be loaded.</span>
            <button type="button" className="details-retry-button" onClick={() => { setStatus("loading"); setAttempt((n) => n + 1); }}>
              <RotateCw size={14} aria-hidden="true" />
              Try again
            </button>
          </div>
        </div>
      )}
      {status === "ready" && (
        <>
          <div ref={containerRef} className="building-heat-map-canvas" aria-label="Heat map of HPD violations near this building" />
          <div className="building-heat-map-legend" aria-label="Heat map legend">
            <span><i className="building-heat-map-swatch building-heat-map-swatch-subject" />This building</span>
            <span><i className="building-heat-map-swatch building-heat-map-swatch-low" />Fewer violations</span>
            <span><i className="building-heat-map-swatch building-heat-map-swatch-high" />More violations</span>
          </div>
        </>
      )}
    </section>
  );
}
