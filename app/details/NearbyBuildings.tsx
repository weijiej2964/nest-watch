"use client";

import Link from "next/link";
import { ArrowUpRight, Building2, MapPin } from "lucide-react";
import { useEffect, useState } from "react";

type NearbyBuilding = {
  bin: string;
  address: string;
  zip: string | null;
  violations: number;
  openViolations: number;
  latestViolation: string | null;
  relation: "same street" | "nearby in ZIP";
};

export default function NearbyBuildings({ bin, address }: { bin: string; address: string }) {
  const [buildings, setBuildings] = useState<NearbyBuilding[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/nearby-buildings?${new URLSearchParams({ bin, address })}`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        setBuildings(Array.isArray(data.buildings) ? data.buildings : []);
        setStatus("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("error");
      });
    return () => controller.abort();
  }, [bin, address]);

  if (status === "loading") return <section className="nearby-section" aria-busy="true"><p className="eyebrow">Nearby buildings</p><p className="nearby-state">Looking for buildings with violations nearby...</p></section>;
  if (status === "error") return <section className="nearby-section"><p className="eyebrow">Nearby buildings</p><p className="nearby-state">Nearby building records are unavailable right now.</p></section>;
  if (!buildings.length) return null;

  return (
    <section className="nearby-section" aria-labelledby="nearby-buildings-title">
      <div className="nearby-heading">
        <div>
          <p className="eyebrow">Around this building</p>
          <h2 id="nearby-buildings-title">Nearby buildings with violations</h2>
          <p className="nearby-copy">Other buildings with HPD violations, ranked by address proximity when they share this street.</p>
        </div>
        <Building2 size={22} aria-hidden="true" />
      </div>
      <div className="nearby-grid">
        {buildings.map((building) => (
          <Link key={building.bin} href={`/details?${new URLSearchParams({ bin: building.bin, address: `${building.address}${building.zip ? `, New York, NY ${building.zip}` : ", New York, NY"}` })}`} className="nearby-card">
            <div className="nearby-card-topline">
              <span className="nearby-address">{building.address}</span>
              <ArrowUpRight size={17} aria-hidden="true" />
            </div>
            <div className="nearby-meta"><span><MapPin size={13} aria-hidden="true" />{building.relation}</span><span>{building.violations} violations</span></div>
            <div className="nearby-stat"><strong>{building.openViolations}</strong><span>open HPD violations</span></div>
          </Link>
        ))}
      </div>
    </section>
  );
}
