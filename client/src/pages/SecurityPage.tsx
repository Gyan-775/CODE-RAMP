import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faMagnifyingGlass, faCopy } from "@fortawesome/free-solid-svg-icons";
import { useSessionContext } from "../context/SessionContext.js";
import type { SecurityFinding } from "../types/index.js";

const SEVERITIES = ["all", "high", "medium", "low", "info"] as const;

export function SecurityPage() {
  const navigate = useNavigate();
  const { analysis } = useSessionContext();
  const [selected, setSelected] = useState<SecurityFinding | null>(null);
  const [severity, setSeverity] = useState<(typeof SEVERITIES)[number]>("all");
  const [query, setQuery] = useState("");

  const findings = analysis?.securityFindings ?? [];
  const visibleFindings = useMemo(() => findings.filter((finding) => {
    const matchesSeverity = severity === "all" || finding.severity === severity;
    const searchText = `${finding.finding_type} ${finding.file_path} ${finding.description}`.toLowerCase();
    return matchesSeverity && searchText.includes(query.toLowerCase());
  }), [findings, query, severity]);

  if (!analysis) {
    return (
      <div className="page">
        <div className="empty-state card">
          <h3>No repository selected</h3>
          <p>Import a repository to review its security preflight findings.</p>
          <button className="button primary" onClick={() => navigate("/")}>Import repository</button>
        </div>
      </div>
    );
  }

  const counts = {
    high: findings.filter((finding) => finding.severity === "high").length,
    medium: findings.filter((finding) => finding.severity === "medium").length,
    low: findings.filter((finding) => finding.severity === "low").length,
    info: findings.filter((finding) => finding.severity === "info").length,
  };

  return (
    <div className="page security-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Security preflight</h1>
          <p className="page-subtitle">{analysis.repo.owner}/{analysis.repo.name} · {findings.length} findings from repository analysis</p>
        </div>
      </div>
      <section className="card severity-card">
        <div className="stat-strip">
          <div className="stat-cell"><div className="stat-label">High</div><div className="stat-value">{counts.high}</div></div>
          <div className="stat-cell"><div className="stat-label">Medium</div><div className="stat-value amber">{counts.medium}</div></div>
          <div className="stat-cell"><div className="stat-label">Low</div><div className="stat-value">{counts.low}</div></div>
          <div className="stat-cell"><div className="stat-label">Informational</div><div className="stat-value">{counts.info}</div></div>
        </div>
      </section>
      <div className="security-toolbar">
        <div className="segmented severity-filter">
          {SEVERITIES.map((value) => (
            <button key={value} className={severity === value ? "active" : ""} onClick={() => setSeverity(value)}>
              {value === "all" ? "All" : value}
            </button>
          ))}
        </div>
        <label className="canvas-search"><FontAwesomeIcon icon={faMagnifyingGlass} /><input placeholder="Search findings" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      </div>
      <section className="card findings-card">
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Severity</th><th>Finding</th><th>Location</th><th>Description</th></tr></thead>
            <tbody>
              {visibleFindings.length ? visibleFindings.map((finding, index) => (
                <tr key={`${finding.file_path}-${finding.finding_type}-${index}`} onClick={() => setSelected(finding)}>
                  <td><span className={`status-pill ${finding.severity === "high" ? "rose" : finding.severity === "medium" ? "amber" : ""}`}><i />{finding.severity}</span></td>
                  <td>{finding.finding_type}</td>
                  <td className="mono">{finding.file_path}</td>
                  <td>{finding.description}</td>
                </tr>
              )) : <tr><td colSpan={4}>No findings match this filter.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      {selected && (
        <aside className="finding-drawer">
          <div className="drawer-header">
            <h2>Finding</h2>
            <button className="icon-button" onClick={() => setSelected(null)} aria-label="Close finding details">×</button>
          </div>
          <div className="drawer-body">
            <span className={`status-pill ${selected.severity === "high" ? "rose" : selected.severity === "medium" ? "amber" : ""}`}><i />{selected.severity}</span>
            <h3>{selected.finding_type}</h3>
            <p>{selected.description}</p>
            <h4>Source</h4>
            <code className="mono">{selected.file_path}</code>
            <h4>Suggested remediation</h4>
            <p>{selected.remediation}</p>
            <div className="drawer-actions">
              <button className="button secondary" onClick={() => navigate("/mentor")}>Ask mentor</button>
              <button className="button primary" onClick={() => void navigator.clipboard?.writeText(selected.remediation)}><FontAwesomeIcon icon={faCopy} />Copy remediation</button>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
