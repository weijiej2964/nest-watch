"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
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

export default function BuildingDetailsPage() {
  const searchParams = useSearchParams();
  const bin = searchParams.get("bin");

  const [violations, setViolations] = useState<Violation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    console.log(violations);
    if (!bin) {
      setLoading(false);
      return;
    }

    async function loadViolations() {
      try {
        const response = await fetch(
          `/api/violations?bin=${encodeURIComponent(bin)}`,
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error ?? "Could not load violations.");
        }

        setViolations(data);
      } catch (error) {
        setError(
          error instanceof Error ? error.message : "Could not load violations.",
        );
      } finally {
        setLoading(false);
      }
    }

    loadViolations();
  }, [bin]);

  if (!bin) {
    return (
      <main>
        <p>No building ID was provided.</p>
      </main>
    );
  }

  const building = violations[0];

  return (
    <main className="details-page">
      <section className="building-summary">
        <p className="eyebrow">Property overview</p>
        <h1 className="bName">Building Details</h1>

        <div className="building-info">
          <p>
            <strong>BIN</strong>
            <span>{bin}</span>
          </p>

          {building && (
            <>
              <p>
                <strong>Address</strong>
                <span>
                  {building.house_number} {building.street}
                </span>
              </p>
              <p>
                <strong>Borough</strong>
                <span>{building.boro}</span>
              </p>
            </>
          )}
        </div>
      </section>

      <section className="violations-section">
        <div className="violations-heading">
          <div>
            <p className="eyebrow">Records</p>
            <h2 className="violation-title">Violations</h2>
          </div>
          <span className="violation-count">{violations.length}</span>
        </div>

        <div className="violations-state">
          {loading && <p>Loading violations...</p>}

          {error && <p>{error}</p>}

          {!loading && !error && violations.length === 0 && (
            <p>No DOB violations were found for this building.</p>
          )}
        </div>

        <div className="violations-horizontal">
          {violations.map((violation, index) => (
            <article
              key={violation.violation_number ?? index}
              className="violation-container"
            >
              <div className="violation-topline">
                <p>
                  <strong>#️⃣</strong>{" "}
                  {violation.violation_number ?? "Not listed"}
                </p>
                <p>
                  <strong>📅</strong> {violation.issue_date ?? "Not listed"}
                </p>
              </div>
              <p>
                <strong>⚠️</strong>{" "}
                {violation.violation_type ??
                  violation.violation_type_code ??
                  "Not listed"}
              </p>
              <p>
                <strong>Category:</strong>{" "}
                {violation.violation_category ?? "Not listed"}
              </p>
              <p>
                <strong>📝</strong> {violation.description ?? "Not listed"}
              </p>
              <p>
                <strong>Disposition date:</strong>{" "}
                {violation.disposition_date ?? "Still open or not listed"}
              </p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
