import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight, faCheck } from "@fortawesome/free-solid-svg-icons";
import { getReadinessReport } from "../api/client.js";
import { useSessionContext } from "../context/SessionContext.js";
import type { ReadinessReport } from "../types/index.js";

export function ReadinessPage() {
  const navigate = useNavigate();
  const { analysis, session } = useSessionContext();
  const [report, setReport] = useState<ReadinessReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      setReport(await getReadinessReport(session.id));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load the readiness report.");
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  if (!analysis) {
    return (
      <div className="page">
        <div className="empty-state card">
          <h3>No repository selected</h3>
          <p>Import a repository to build a readiness report from your learning progress.</p>
          <button className="button primary" onClick={() => navigate("/")}>Import repository</button>
        </div>
      </div>
    );
  }

  const ready = report?.state === "CONTRIBUTION_READY";
  const scores = report ? Object.entries(report.conceptScores) : [];

  return (
    <div className="page readiness-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Readiness</h1>
          <p className="page-subtitle">Evidence from your work across {analysis.repo.owner}/{analysis.repo.name}.</p>
        </div>
      </div>

      {loading && <section className="card card-body" role="status">Loading readiness report…</section>}
      {!session && <section className="card card-body">An active onboarding session is required to calculate readiness.</section>}
      {error && (
        <section className="card card-body" role="alert">
          <p>{error}</p>
          <button className="button secondary" onClick={() => void loadReport()}>Retry</button>
        </section>
      )}
      {!loading && report && (
        <>
          <section className="card readiness-hero">
            <div>
              <span className="readiness-score mono">{report.overallScore}<em>/100</em></span>
              <span className={`status-pill ${ready ? "" : "amber"}`}><i />{ready ? "Ready to contribute" : "Keep learning"}</span>
            </div>
            <p>{report.reason}</p>
          </section>

          <section className="card">
            <div className="card-header"><h2 className="card-title">Concept progress</h2></div>
            <div className="stat-strip readiness-breakdown">
              {scores.map(([concept, score]) => (
                <div className="stat-cell" key={concept}>
                  <div className="stat-label">{concept.replace(/_/g, " ")}</div>
                  <div className="stat-value">{score ?? "—"}</div>
                  {score !== null && <div className="progress-track"><span style={{ width: `${Math.max(0, Math.min(score, 100))}%` }} /></div>}
                </div>
              ))}
            </div>
          </section>

          <div className="readiness-grid">
            <section className="card">
              <div className="card-header"><h2 className="card-title">Knowledge gaps</h2></div>
              <div className="gap-list">
                {report.gapsRemaining.length ? report.gapsRemaining.map((gap) => (
                  <button key={gap} onClick={() => navigate("/knowledge")}>
                    <div><b>{gap.replace(/_/g, " ")}</b><span>Review this concept in the Knowledge Map</span></div>
                    <em>Review →</em>
                  </button>
                )) : <p className="card-body">No unresolved knowledge gaps were reported.</p>}
              </div>
            </section>
            <section className="card">
              <div className="card-header"><h2 className="card-title">Resolved gaps</h2></div>
              <div className="card-body">
                {report.gapsResolved.length ? report.gapsResolved.map((gap) => (
                  <p key={gap}><FontAwesomeIcon icon={faCheck} /> {gap.replace(/_/g, " ")}</p>
                )) : <p>No gaps have been marked resolved yet.</p>}
              </div>
            </section>
          </div>
          <div className="readiness-actions">
            <button className="button primary" onClick={() => navigate("/")}>Start another repository <FontAwesomeIcon icon={faArrowRight} /></button>
          </div>
        </>
      )}
    </div>
  );
}
