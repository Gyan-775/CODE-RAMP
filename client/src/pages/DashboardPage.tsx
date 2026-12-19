import { useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faGithub } from "@fortawesome/free-brands-svg-icons";
import { faArrowRight, faShieldHalved } from "@fortawesome/free-solid-svg-icons";
import { useSessionContext } from "../context/SessionContext.js";
import { MermaidDiagram } from "../components/MermaidDiagram.js";

const LEARNING_STEPS = [
  { label: "Understand codebase", path: "/dashboard" },
  { label: "AI mentor", path: "/mentor" },
  { label: "Knowledge map", path: "/knowledge" },
  { label: "Learning roadmap", path: "/roadmap" },
  { label: "Security preflight", path: "/security" },
  { label: "First contribution", path: "/contribution" },
  { label: "Readiness", path: "/readiness" },
];

export function DashboardPage() {
  const navigate = useNavigate();
  const { analysis } = useSessionContext();

  if (!analysis) {
    return (
      <div className="page">
        <div className="empty-state card">
          <div className="empty-icon"><FontAwesomeIcon icon={faGithub} /></div>
          <h3>No repository selected</h3>
          <p>Import a public repository to begin its overview.</p>
          <button className="button primary" onClick={() => navigate("/")}>Import repository</button>
        </div>
      </div>
    );
  }

  const { repo, architecture, importantFiles, securityFindings, setup } = analysis;
  const findingsBySeverity = {
    high: securityFindings.filter((finding) => finding.severity === "high").length,
    medium: securityFindings.filter((finding) => finding.severity === "medium").length,
    low: securityFindings.filter((finding) => finding.severity === "low").length,
  };
  const firstFinding = securityFindings[0];
  const files = importantFiles.slice(0, 5);

  return (
    <div className="page">
      <header className="repo-header">
        <div className="repo-heading">
          <div className="repo-github"><FontAwesomeIcon icon={faGithub} /></div>
          <div>
            <h1><span>{repo.owner}</span> / {repo.name}</h1>
            <p>{repo.description || "No repository description was provided."}</p>
          </div>
        </div>
        <span className="status-pill"><i />GitHub repository</span>
      </header>

      <div className="repo-meta">
        <span>{repo.language || "Language not detected"}</span>
        <span>☆ {repo.stars}</span>
        <span>Default branch <code className="mono">{repo.defaultBranch || "Not provided"}</code></span>
      </div>
      <div className="repo-tabs">
        <button className="active">Overview</button>
        <button>Architecture</button>
        <button>Files <b className="mono">{importantFiles.length}</b></button>
        <button>Security <b className="mono">{securityFindings.length}</b></button>
      </div>

      <section className="card stat-card">
        <div className="stat-strip">
          <div className="stat-cell"><div className="stat-label">Classified files</div><div className="stat-value">{importantFiles.length}</div><div className="stat-note">Included in this analysis</div></div>
          <div className="stat-cell"><div className="stat-label">Architecture layers</div><div className="stat-value">{architecture.layers.length}</div><div className="stat-note">Returned by repository analysis</div></div>
          <div className="stat-cell"><div className="stat-label">Security findings</div><div className="stat-value">{securityFindings.length}</div><div className="stat-note">From the analysis preflight</div></div>
          <div className="stat-cell"><div className="stat-label">Setup steps</div><div className="stat-value">{setup.steps.length}</div><div className="stat-note">Repository-specific guidance</div></div>
        </div>
      </section>

      <div className="overview-grid">
        <div className="overview-main">
          <section className="card">
            <div className="card-header">
              <div className="card-heading-inline"><h2 className="card-title">Architecture</h2></div>
            </div>
            <div className="card-body">
              <p className="architecture-summary">{architecture.summary}</p>
              {architecture.diagram && <div className="mermaid-wrap"><MermaidDiagram chart={architecture.diagram} /></div>}
              <ul className="architecture-layers">
                {architecture.layers.map((layer) => <li key={layer}>{layer}</li>)}
              </ul>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div><h2 className="card-title">Important files</h2><p className="card-subtitle">Selected from the imported repository</p></div>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>#</th><th>File</th><th>Role</th><th>Why it matters</th></tr></thead>
                <tbody>
                  {files.length ? files.map((file, index) => (
                    <tr key={file.path}>
                      <td className="mono">{String(index + 1).padStart(2, "0")}</td>
                      <td className="mono">{file.path}</td>
                      <td><span className={`role-tag ${file.role === "source" ? "js" : file.role === "entry_point" ? "html" : "docs"}`}>{file.role.replace("_", " ")}</span></td>
                      <td>{file.reason}</td>
                    </tr>
                  )) : <tr><td colSpan={4}>No important files were returned for this analysis.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <div className="card-header"><h2 className="card-title">Getting started</h2></div>
            <div className="card-body">
              <p>{setup.notes || "Setup guidance based on the imported repository."}</p>
              {setup.prerequisites.length > 0 && <p><strong>Prerequisites:</strong> {setup.prerequisites.join(", ")}</p>}
              <ol>{setup.steps.map((step) => <li key={step}>{step}</li>)}</ol>
            </div>
          </section>
        </div>

        <aside className="overview-rail">
          <section className="card">
            <div className="card-header"><h2 className="card-title">Continue learning</h2></div>
            <div className="card-body">
              <p>Explore the imported repository with the learning tools.</p>
              <div className="onboarding-list">
                {LEARNING_STEPS.map((step) => (
                  <div key={step.path}>
                    <span className="mono">›</span>
                    <b>{step.label}</b>
                    <button className="card-link" onClick={() => navigate(step.path)} aria-label={`Open ${step.label}`}>Open</button>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-header"><h2 className="card-title">Security preflight</h2></div>
            <div className="severity-strip">
              <div><b>{findingsBySeverity.high}</b><span>High</span></div>
              <div><b className="amber">{findingsBySeverity.medium}</b><span>Medium</span></div>
              <div><b>{findingsBySeverity.low}</b><span>Low</span></div>
            </div>
            <div className="finding-preview">
              {firstFinding ? (
                <>
                  <span className="status-pill amber"><i />{firstFinding.severity}</span>
                  <b>{firstFinding.finding_type}</b>
                  <code>{firstFinding.file_path}</code>
                  <p>{firstFinding.description}</p>
                </>
              ) : (
                <p><FontAwesomeIcon icon={faShieldHalved} /> No findings were returned by this preflight.</p>
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-header"><h2 className="card-title">Ask about this repository</h2></div>
            <div className="card-body">
              <p>Ask the mentor about files, architecture, or setup instructions.</p>
              <button className="button primary full" onClick={() => navigate("/mentor")}>Open AI mentor <FontAwesomeIcon icon={faArrowRight} /></button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
