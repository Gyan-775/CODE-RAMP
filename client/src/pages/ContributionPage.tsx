import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faGithub } from "@fortawesome/free-brands-svg-icons";
import { faArrowRight } from "@fortawesome/free-solid-svg-icons";
import { generateContributionTask, getContributionTask } from "../api/client.js";
import { useSessionContext } from "../context/SessionContext.js";
import type { ContributionTaskRow } from "../types/index.js";

function parseList(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) return parsed;
  } catch {
    return [value];
  }
  return [value];
}

export function ContributionPage() {
  const navigate = useNavigate();
  const { analysis, session } = useSessionContext();
  const [task, setTask] = useState<ContributionTaskRow | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTask = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const result = await getContributionTask(session.id);
      setTask(result.task);
    } catch (loadError) {
      const message = loadError instanceof Error ? loadError.message : "Could not load a contribution task.";
      if (message === "No contribution task found") setTask(null);
      else setError(message);
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void loadTask();
  }, [loadTask]);

  async function createTask() {
    if (!session) return;
    setGenerating(true);
    setError(null);
    try {
      const result = await generateContributionTask(session.id);
      setTask(result.task);
    } catch (generationError) {
      setError(generationError instanceof Error ? generationError.message : "Could not generate a contribution task.");
    } finally {
      setGenerating(false);
    }
  }

  if (!analysis) {
    return (
      <div className="page">
        <div className="empty-state card">
          <h3>No repository selected</h3>
          <p>Import a repository to get a contribution suggestion grounded in its code.</p>
          <button className="button primary" onClick={() => navigate("/")}>Import repository</button>
        </div>
      </div>
    );
  }

  const relevantFiles = parseList(task?.relevant_files ?? null);
  const verificationSteps = parseList(task?.verification_steps ?? null);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Make your first change</h1>
          <p className="page-subtitle">A safe contribution path for {analysis.repo.owner}/{analysis.repo.name}.</p>
        </div>
      </div>
      {error && <section className="card card-body" role="alert">{error}</section>}
      {loading && <section className="card card-body" role="status">Checking for a saved contribution task…</section>}
      {!loading && !task && (
        <section className="card empty-state">
          <h2>No contribution task yet</h2>
          <p>Generate a repository-specific task when you are ready to start.</p>
          <button className="button primary" onClick={() => void createTask()} disabled={generating || !session}>
            {generating ? "Generating…" : "Suggest a first contribution"}
          </button>
        </section>
      )}
      {task && (
        <div className="contribution-grid">
          <main>
            <section className="card active-task">
              <div className="card-header">
                <h2 className="card-title">{task.title}</h2>
                <span className="status-pill sky"><i />{task.difficulty}</span>
              </div>
              <div className="card-body">
                <p>{task.description}</p>
                {task.related_patterns && <><h3>Existing patterns</h3><p>{task.related_patterns}</p></>}
                {relevantFiles.length > 0 && <><h3>Relevant files</h3><ul>{relevantFiles.map((file) => <li key={file}><code className="inline-code">{file}</code></li>)}</ul></>}
                {verificationSteps.length > 0 && <><h3>Verification</h3><ol>{verificationSteps.map((step) => <li key={step}>{step}</li>)}</ol></>}
                {task.security_considerations && <><h3>Security considerations</h3><p>{task.security_considerations}</p></>}
              </div>
            </section>
          </main>
          <aside className="contribution-rail">
            <section className="card">
              <div className="card-header"><h2 className="card-title">Why this task</h2></div>
              <div className="card-body">
                <p>{task.blast_radius_justification || "Review the task scope before making changes."}</p>
                {task.secure_check_result && <p>{task.secure_check_result}</p>}
                <button className="button secondary full" onClick={() => navigate("/mentor")}>Ask the mentor</button>
              </div>
            </section>
            <button className="button secondary full" onClick={() => void createTask()} disabled={generating}>
              <FontAwesomeIcon icon={faGithub} />Generate another suggestion
            </button>
            <button className="button primary full" onClick={() => navigate("/readiness")}>
              Check readiness <FontAwesomeIcon icon={faArrowRight} />
            </button>
          </aside>
        </div>
      )}
    </div>
  );
}
