"use client";

import { Suspense, useEffect, useState } from "react";
import { MessageSquare, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import BuildingPhotos from "./BuildingPhotos";
import BuildingDashboard from "./dashboard";
import PropertyMarketLinks from "./PropertyMarketLinks";
import NearbyBuildings from "./NearbyBuildings";
import BuildingMap from "./BuildingMap";
import BuildingHeatMap from "./BuildingHeatMap";
import BuildingQuickOverview from "./BuildingQuickOverview";
import CommunityNotes from "./CommunityNotes";
import "./style.css";
type Violation = {
  bin?: string;
  boro?: string;
  house_number?: string;
  street?: string;
  issue_date?: string;
  violation_type_code?: string;
  violation_type?: string;
  violation_number?: string;
  violation_category?: string;
  description?: string;
  disposition_date?: string;
  disposition_comments?: string;
  ecb_number?: string;
};

function recordText(value?: string) {
  return value?.replace(/\s+/g, " ").trim() || "Not provided in the record";
}

function formatRecordDate(value?: string) {
  const raw = value?.trim();
  if (!raw) return "Not provided in the record";
  const parts =
    /^(\d{4})(\d{2})(\d{2})$/.exec(raw) ??
    /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(raw);
  if (!parts) return "Date unavailable";
  const [, year, month, day] = parts;
  const date = new Date(`${year}-${month}-${day}T00:00:00Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() + 1 !== Number(month) ||
    date.getUTCDate() !== Number(day)
  ) {
    return "Date unavailable";
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export default function BuildingDetailsPage() {
  return (
    <Suspense
      fallback={
        <main className="details-page">
          <p role="status">Loading building details...</p>
        </main>
      }
    >
      <BuildingDetailsByBin />
    </Suspense>
  );
}

function BuildingDetailsByBin() {
  const searchParams = useSearchParams();
  return <BuildingDetailsContent key={searchParams.get("bin")} />;
}

function BuildingDetailsContent() {
  const searchParams = useSearchParams();
  const bin = searchParams.get("bin");

  const [violations, setViolations] = useState<Violation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"overview" | "dashboard">("overview");

  useEffect(() => {
    if (!bin) {
      return;
    }
    const requestUrl = `/api/violations?bin=${encodeURIComponent(bin)}`;
    const controller = new AbortController();

    async function loadViolations() {
      try {
        const response = await fetch(requestUrl, { signal: controller.signal });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error ?? "Could not load violations.");
        }

        if (
          !Array.isArray(data) ||
          data.some((item) => !item || typeof item !== "object")
        ) {
          throw new Error(
            "Could not read the violation records. Please try again.",
          );
        }
        if (!controller.signal.aborted) setViolations(data);
      } catch (error) {
        if (controller.signal.aborted) return;
        setError(
          error instanceof Error ? error.message : "Could not load violations.",
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadViolations();
    return () => controller.abort();
  }, [bin]);

  if (!bin) {
    return (
      <main className="details-page">
        <p>No building ID was provided.</p>
      </main>
    );
  }

  const building = violations[0];
  const validBin = /^\d{7}$/.test(bin);
  const noViolations = !loading && !error && violations.length === 0;
  const boroughs: Record<string, string> = {
    "1": "Manhattan",
    "2": "Bronx",
    "3": "Brooklyn",
    "4": "Queens",
    "5": "Staten Island",
  };
  const address =
    searchParams.get("address")?.trim() ||
    (building?.house_number && building?.street
      ? `${building.house_number.trim()} ${building.street.trim()}, ${boroughs[building.boro ?? ""] ?? building.boro ?? "New York"}, NY`
      : "");

  return (
    <main className="details-page">
      <section className="building-summary">
        <BuildingPhotos
          key={`${bin}:${address}`}
          bin={bin}
          address={address}
          resolving={loading}
        />
        <div className="building-summary-content">
          <p className="eyebrow">Property overview</p>
          <h1 className="bName">Building Details</h1>

          <div className="building-info">
            <p>
              <strong>BIN</strong>
              <span>{bin}</span>
            </p>

            {address && (
              <p>
                <strong>Address</strong>
                <span>{address}</span>
              </p>
            )}
            {building?.boro && (
              <>
                <p>
                  <strong>Borough</strong>
                  <span>{boroughs[building.boro] ?? building.boro}</span>
                </p>
              </>
            )}
          </div>
          {validBin && (
            <a href="#community-notes" className="building-map-link">
              <MessageSquare size={16} aria-hidden="true" />
              Community notes
            </a>
          )}
        </div>
      </section>

      <BuildingMap address={address} />
      <BuildingHeatMap bin={bin} address={address} />
      <BuildingQuickOverview bin={bin} address={address} />
      {validBin && (
        <CommunityNotes bin={bin} address={address} sample={searchParams.get("notes") === "sample"} />
      )}
      <PropertyMarketLinks address={address} />

      {tab === "overview" && <NearbyBuildings bin={bin} address={address} />}

      <div className="mb-8 mt-12 flex flex-wrap items-center justify-center gap-3 border-b border-white/20 pb-5" role="tablist" aria-label="Building details views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "overview"}
          onClick={() => setTab("overview")}
          className={`rounded-full border px-4 py-2 text-sm transition-colors ${
            tab === "overview"
              ? "border-white bg-white text-[#060608]"
              : "border-white/15 text-white/55 hover:border-white/30 hover:text-white"
          }`}
        >
          DOB overview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "dashboard"}
          onClick={() => setTab("dashboard")}
          className={`rounded-full border px-4 py-2 text-sm transition-colors ${
            tab === "dashboard"
              ? "border-white bg-white text-[#060608]"
              : "border-white/15 text-white/55 hover:border-white/30 hover:text-white"
          }`}
        >
          Dashboard
        </button>
      </div>

      {tab === "dashboard" ? (
        <section
          className="rounded-2xl border border-white/10 bg-black/20 p-5 pt-8 sm:p-8 sm:pt-10"
          role="tabpanel"
          aria-label="Dashboard"
        >
          <div className="mb-6">
            <p className="eyebrow">Housing and buildings records</p>
            <h2 className="violation-title">Dashboard</h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/45">
              Compare housing violations from HPD, resident reports from 311 and
              violations from DOB for this building.
            </p>
          </div>
          <BuildingDashboard bin={bin} />
        </section>
      ) : noViolations ? (
        <section
          className="violations-section violations-clear"
          aria-labelledby="no-violations-title"
          role="status"
        >
          <div className="violations-clear-icon">
            <ShieldCheck size={32} aria-hidden="true" />
          </div>
          <p className="eyebrow">Building records</p>
          <h2 id="no-violations-title">No DOB violations found</h2>
          <p>
            No DOB violation records were returned for this building in NYC Open
            Data.
          </p>
          <span className="violations-clear-note">
            This result covers the DOB records available through this search.
          </span>
          <Link href="/" className="details-search-link">
            Search another building
          </Link>
        </section>
      ) : (
        <section className="violations-section">
          <div className="violations-heading">
            <div>
              <p className="eyebrow">Records</p>
              <h2 className="violation-title">Violations</h2>
            </div>
            {!loading && !error && (
              <span className="violation-count">{violations.length}</span>
            )}
          </div>

          <div className="violations-state">
            {loading && <p role="status">Loading violations...</p>}

            {error && <p role="alert">{error}</p>}
          </div>

          {violations.length > 0 && (
            <div className="violations-horizontal">
              {violations.map((violation, index) => (
                <article
                  key={`${violation.violation_number ?? "violation"}-${index}`}
                  className="violation-container"
                >
                  <div className="violation-topline">
                    <p>
                      <strong>Violation number</strong>
                      <span>{recordText(violation.violation_number)}</span>
                    </p>
                    <p>
                      <strong>Date issued</strong>
                      <span>{formatRecordDate(violation.issue_date)}</span>
                    </p>
                  </div>
                  <dl className="violation-fields">
                    <div>
                      <dt>
                        {violation.violation_type?.trim()
                          ? "Violation type"
                          : "Violation type code"}
                      </dt>
                      <dd>
                        {recordText(
                          violation.violation_type?.trim() ||
                            violation.violation_type_code,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Category</dt>
                      <dd>{recordText(violation.violation_category)}</dd>
                    </div>
                    <div>
                      <dt>Description</dt>
                      <dd>{recordText(violation.description)}</dd>
                    </div>
                    <div>
                      <dt>Disposition date</dt>
                      <dd>{formatRecordDate(violation.disposition_date)}</dd>
                      <dd className="violation-field-help">
                        Date of the recorded outcome or action. A missing date
                        does not confirm whether the violation is still open.
                      </dd>
                    </div>
                    {violation.disposition_comments?.trim() && (
                      <div>
                        <dt>Outcome / action notes</dt>
                        <dd>{recordText(violation.disposition_comments)}</dd>
                      </div>
                    )}
                  </dl>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}