import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight } from "@fortawesome/free-solid-svg-icons";
import { getProgress } from "../api/client.js";
import { useSessionContext } from "../context/SessionContext.js";
import type { KnowledgeConcept } from "../types/index.js";

export function RoadmapPage() {
  const navigate = useNavigate();
  const { analysis, session } = useSessionContext();
  const [concepts, setConcepts] = useState<KnowledgeConcept[]>([]);
  const [overallScore, setOverallScore] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    let active = true;
    setLoading(true);
    setError(null);
    getProgress(session.id)
      .then((progress) => {
        if (!active) return;
        setConcepts(progress.concepts);
        setOverallScore(progress.overallScore);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load learning progress.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session?.id]);

  if (!analysis) {
    return (
      <div className="page">
        <div className="empty-state card">
          <h3>No repository selected</h3>
          <p>Import a repository to build a learning path from your progress.</p>
          <button className="button primary" onClick={() => navigate("/")}>Import repository</button>
        </div>
      </div>
    );
  }

  return (
    <div className="page roadmap-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Learning roadmap</h1>
          <p className="page-subtitle">{analysis.repo.owner}/{analysis.repo.name}</p>
        </div>
        {overallScore !== null && <div className="roadmap-progress"><span className="mono">Overall score {overallScore}%</span></div>}
      </div>
      {loading && <section className="card card-body" role="status">Loading learning progress…</section>}
      {error && <section className="card card-body" role="alert">{error}</section>}
      {!loading && !error && (
        <div className="roadmap-grid">
          <main className="roadmap-main">
            {concepts.length ? concepts.map((concept) => (
              <article className="module-card" key={concept.concept_key}>
                <div className="module-content">
                  <div className="module-heading">
                    <div>
                      <h2>{concept.concept_key.replace(/_/g, " ")}</h2>
                      <p>{concept.status.replace(/_/g, " ")}</p>
                    </div>
                    <div className="module-meta">
                      <span className="mono">{concept.current_score === null ? "Not assessed" : `${concept.current_score}%`}</span>
                    </div>
                  </div>
                  {concept.current_score !== null && <div className="progress-track"><span style={{ width: `${Math.max(0, Math.min(concept.current_score, 100))}%` }} /></div>}
                </div>
              </article>
            )) : <section className="card card-body">No learning concepts are available for this session yet.</section>}
          </main>
          <aside className="roadmap-rail">
            <section className="card">
              <div className="card-header"><h2 className="card-title">Continue learning</h2></div>
              <div className="card-body">
                <p>Ask the mentor a question about this repository, then return to review your concept progress.</p>
                <button className="button primary full" onClick={() => navigate("/mentor")}>Open AI mentor <FontAwesomeIcon icon={faArrowRight} /></button>
              </div>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
