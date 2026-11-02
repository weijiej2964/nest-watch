"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Loader2, ShieldCheck } from "lucide-react";
import "../style.css";

type Violation = {
  violation_number?: string;
  issue_date?: string;
  violation_type?: string;
  violation_type_code?: string;
  violation_category?: string;
  description?: string;
  disposition_date?: string;
};

type ComparisonBuilding = {
  bin: string;
  address: string;
  violations: Violation[];
  loading: boolean;
  error: string;
};

const boroughs: Record<string, string> = {
  "1": "Manhattan",
  "2": "Bronx",
  "3": "Brooklyn",
  "4": "Queens",
  "5": "Staten Island",
};

function recordText(value?: string) {
  return value?.replace(/\s+/g, " ").trim() || "Not provided";
}

function formatDate(value?: string) {
  const match = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(value?.trim() ?? "");
  if (!match) return "Date unavailable";
  const date = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export default function CompareBuildingsPage() {
  const [buildings, setBuildings] = useState<ComparisonBuilding[]>([]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const bins = params.getAll("bin");
    const addresses = params.getAll("address");
    const uniqueBins = [...new Set(bins)].slice(0, 3);

    const initialBuildings = uniqueBins.map((bin, index) => ({
      bin,
      address: addresses[index]?.trim() || "Address unavailable",
      violations: [],
      loading: true,
      error: "",
    }));
    setBuildings(initialBuildings);

    if (initialBuildings.length === 0) return;

    let cancelled = false;

    async function loadBuildings() {
      await Promise.all(initialBuildings.map(async (building) => {
        try {
          const response = await fetch(`/api/violations?bin=${encodeURIComponent(building.bin)}`);
          const data = await response.json();
          if (!response.ok || !Array.isArray(data)) {
            throw new Error(data.error ?? "Could not load violations.");
          }

          if (!cancelled) {
            setBuildings((previous) => previous.map((item) => item.bin === building.bin
              ? {
                ...item,
                address: item.address === "Address unavailable"
                  ? getAddressFromViolation(data[0])
                  : item.address,
                violations: data,
                loading: false,
              }
              : item));
          }
        } catch (error) {
          if (!cancelled) {
            setBuildings((previous) => previous.map((item) => item.bin === building.bin
              ? { ...item, loading: false, error: error instanceof Error ? error.message : "Could not load violations." }
              : item));
          }
        }
      }));
    }

    void loadBuildings();
    return () => {
      cancelled = true;
    };
  }, []);

  if (buildings.length < 2) {
    return (
      <main className="details-page compare-page">
        <Link href="/profile#bookmarks" className="compare-back-link"><ArrowLeft size={16} /> Back to saved buildings</Link>
        <section className="compare-empty">
          <p className="eyebrow">Building comparison</p>
          <h1>Choose at least two saved buildings</h1>
          <p>Return to your profile and select two or three saved buildings to compare.</p>
          <Link href="/profile#bookmarks" className="details-search-link">Go to saved buildings</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="details-page compare-page">
      <div className="compare-header">
        <div>
          <Link href="/profile#bookmarks" className="compare-back-link"><ArrowLeft size={16} /> Saved buildings</Link>
          <p className="eyebrow">Saved buildings</p>
          <h1 className="bName">Compare buildings</h1>
          <p className="compare-intro">Review violation totals and records across your saved properties.</p>
        </div>
      </div>

      <section className="compare-grid" aria-label="Building comparison">
        {buildings.map((building) => (
          <article className="compare-card" key={building.bin}>
            <div className="compare-card-heading">
              <div>
                <p className="eyebrow">Property</p>
                <h2>{building.address}</h2>
                <p className="compare-bin">BIN {building.bin}</p>
              </div>
              <Link
                href={`/details?${new URLSearchParams({ bin: building.bin, address: building.address })}`}
                className="compare-detail-link"
                aria-label={`Open full details for ${building.address}`}
                title="Open full details"
              >
                <ExternalLink size={16} />
              </Link>
            </div>

            <div className="compare-stat">
              <span>Violation records</span>
              {building.loading ? <Loader2 className="size-4 animate-spin" aria-label="Loading" /> : <strong>{building.error ? "—" : building.violations.length}</strong>}
            </div>

            {building.loading ? (
              <p className="compare-state" role="status">Loading records...</p>
            ) : building.error ? (
              <p className="compare-state" role="alert">{building.error}</p>
            ) : building.violations.length === 0 ? (
              <div className="compare-clear"><ShieldCheck size={18} /><span>No DOB violations found.</span></div>
            ) : (
              <div className="compare-records">
                {building.violations.map((violation, index) => (
                  <details className="compare-record" key={`${building.bin}-${violation.violation_number ?? "record"}-${index}`}>
                    <summary>
                      <span>{recordText(violation.violation_type || violation.violation_type_code)}</span>
                      <small>{formatDate(violation.issue_date)}</small>
                    </summary>
                    <dl>
                      <div><dt>Violation number</dt><dd>{recordText(violation.violation_number)}</dd></div>
                      <div><dt>Category</dt><dd>{recordText(violation.violation_category)}</dd></div>
                      <div><dt>Description</dt><dd>{recordText(violation.description)}</dd></div>
                      <div><dt>Disposition date</dt><dd>{formatDate(violation.disposition_date)}</dd></div>
                    </dl>
                  </details>
                ))}
              </div>
            )}
          </article>
        ))}
      </section>
    </main>
  );
}

function getAddressFromViolation(violation?: Violation & { house_number?: string; street?: string; boro?: string }) {
  if (!violation?.house_number || !violation.street) return "Address unavailable";
  return `${violation.house_number.trim()} ${violation.street.trim()}, ${boroughs[violation.boro ?? ""] ?? violation.boro ?? "New York"}, NY`;
}
