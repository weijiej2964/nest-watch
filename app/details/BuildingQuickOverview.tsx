"use client";

import { BarChart3 } from "lucide-react";
import { useEffect, useState } from "react";
import type { BuildingComparison } from "@/app/api/building-heat-map/route";

function count(value: number) {
  return Number.isInteger(value) ? value.toLocaleString() : value.toFixed(1);
}

export default function BuildingQuickOverview({ bin }: { bin: string }) {
  const [comparison, setComparison] = useState<BuildingComparison | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/building-heat-map?${new URLSearchParams({ bin })}`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not load comparison.");
        setComparison(data.comparison ?? null);
        setStatus("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("error");
      });
    return () => controller.abort();
  }, [bin]);

  return (
    <section className="building-quick-overview" aria-labelledby="building-quick-overview-title">
      <div className="building-quick-overview-icon" aria-hidden="true">
        <BarChart3 size={19} />
      </div>
      <div className="building-quick-overview-content">
        <p className="eyebrow">Quick read</p>
        <h2 id="building-quick-overview-title">How this building compares</h2>
        {status === "loading" && <p className="building-quick-overview-copy">Comparing this building with others on the same block...</p>}
        {status === "error" && <p className="building-quick-overview-copy">Block comparison is unavailable right now.</p>}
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
