"use client";

import { BarChart3, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";
import type { BuildingComparison } from "@/app/api/building-heat-map/route";
import { loadHeatMapData } from "./heatMapData";

function count(value: number) {
  return Number.isInteger(value) ? value.toLocaleString() : value.toFixed(1);
}

export default function BuildingQuickOverview({ bin, address }: { bin: string; address: string }) {
  const [comparison, setComparison] = useState<BuildingComparison | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    loadHeatMapData(bin, address, attempt > 0)
      .then((data) => {
        if (!active) return;
        if (data.comparisonFailed) throw new Error("Comparison failed to load.");
        setComparison(data.comparison ?? null);
        setStatus("ready");
      })
      .catch(() => {
        if (active) setStatus("error");
      });
    return () => {
      active = false;
    };
  }, [bin, address, attempt]);

  return (
    <section className="building-quick-overview" aria-labelledby="building-quick-overview-title">
      <div className="building-quick-overview-icon" aria-hidden="true">
        <BarChart3 size={19} />
      </div>
      <div className="building-quick-overview-content">
        <p className="eyebrow">Quick read</p>
        <h2 id="building-quick-overview-title">How this building compares</h2>
        {status === "loading" && <p className="building-quick-overview-copy">Comparing this building with others on the same block...</p>}
        {status === "error" && (
          <div className="details-retry building-quick-overview-copy" role="alert">
            <span>The block comparison could not be loaded.</span>
            <button type="button" className="details-retry-button" onClick={() => { setStatus("loading"); setAttempt((n) => n + 1); }}>
              <RotateCw size={14} aria-hidden="true" />
              Try again
            </button>
          </div>
        )}
        {status === "ready" && !comparison && <p className="building-quick-overview-copy">There is not enough block-level data to make a fair comparison yet.</p>}
        {status === "ready" && comparison && (
          <>
            <p className="building-quick-overview-copy">
              {comparison.difference > 0
                ? <><strong>This building has {count(comparison.difference)} fewer</strong> HPD violations than the average of the {comparison.peerCount} other buildings on the same block.</>
                : comparison.difference < 0
                  ? <><strong>This building has {count(Math.abs(comparison.difference))} more</strong> HPD violations than the average of the {comparison.peerCount} other buildings on the same block.</>
                  : <>This building has the <strong>same number</strong> of HPD violations as the average of the {comparison.peerCount} other buildings on the same block.</>}
            </p>
            <div className="building-quick-overview-stats">
              <div><span>This building</span><strong>{count(comparison.subjectViolations)}</strong></div>
              <div><span>Block average</span><strong>{count(comparison.peerAverage)}</strong></div>
              <div><span>Other buildings</span><strong>{comparison.peerCount}</strong></div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
