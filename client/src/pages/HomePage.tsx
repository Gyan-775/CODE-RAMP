import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCheck, faShieldHalved, faArrowRight, faCircleQuestion } from "@fortawesome/free-solid-svg-icons";
import { analyzeRepo, analyzeDemo } from "../api/client.js";
import { useSessionContext } from "../context/SessionContext.js";
import { useNavigate } from "react-router-dom";
import { faGithub, faJs, faPython, faGolang } from "@fortawesome/free-brands-svg-icons";

const URL_PATTERN = /^(https?:\/\/)?(www\.)?github\.com\/[\w.-]+\/[\w.-]+\/?$/;

export function HomePage() {
  const navigate = useNavigate();
  const { analysis, setAnalysis, setSession, clearSession } = useSessionContext();
  const [url, setUrl] = useState("");
  const [depth, setDepth] = useState("Standard");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const normalized = url.trim();
  const valid = URL_PATTERN.test(normalized);
  const match = normalized.match(/github\.com\/([\w.-]+)\/([\w.-]+)/i);

  async function handleAnalyze(demo = false, repositoryUrl = normalized) {
    const urlToAnalyze = repositoryUrl.trim();
    if (!demo && !URL_PATTERN.test(urlToAnalyze)) return;
    setLoading(true); setError(null); clearSession();
    try {
      const result = demo ? await analyzeDemo() : await analyzeRepo(urlToAnalyze);
      setAnalysis(result);
      setSession({ id: result.sessionId, repository_id: result.repoId, created_at: Date.now(), updated_at: Date.now(), mentor_state: "LEARN", overall_status: "LEARNING" });
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis could not be completed.");
    } finally { setLoading(false); }
  }

  const samples = [
    { icon: faJs, repo: "expressjs/express", reason: "Routing, middleware, and a compact HTTP core.", color: "js", stars: "67.5k" },
    { icon: faPython, repo: "pallets/flask", reason: "Extensions, request contexts, and small APIs.", color: "docs", stars: "70.2k" },
    { icon: faGolang, repo: "charmbracelet/bubbletea", reason: "Elm-style state updates and terminal rendering.", color: "css", stars: "33.1k" },
  ];

  return (
    <div className="page page-narrow">
      <span className="sr-only">CodeRamp</span>
      <span className="sr-only">Learn the codebase. Prove you understand it. Ship safely.</span>
      <div className="page-header">
        <div><h1 className="page-title">Import a repository</h1><p className="page-subtitle">Turn unfamiliar source code into a guided path from first read to contribution.</p></div>
        <div className="system-status"><div><span>Public GitHub repositories</span><b className="mono">Select a repository to begin</b></div></div>
      </div>

      {loading ? (
        <div className="card analysis-card">
          <div className="card-header"><h2 className="card-title">Analyzing repository</h2></div>
          <div className="card-body" role="status">
            <p>Fetching repository details and preparing its codebase overview. This may take a little while.</p>
          </div>
          <div className="card-footer"><button className="button ghost" onClick={() => setLoading(false)}>Cancel</button></div>
        </div>
      ) : (
        <div className="import-grid">
          <section className="card import-card">
            <div className="provider-tabs"><button className="active"><FontAwesomeIcon icon={faGithub} /> GitHub</button><button>GitLab</button><button disabled>Bitbucket <span>Soon</span></button></div>
            <div className="card-body">
              <label className="field-label">Repository URL</label>
              <div className={`url-field ${normalized ? (valid ? "valid" : "invalid") : ""}`}>
                <span>https://</span><input data-testid="repo-url-input" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && valid && void handleAnalyze()} placeholder="github.com/owner/repository" />
                {normalized && <FontAwesomeIcon icon={valid ? faCheck : faCircleQuestion} />}
              </div>
              <p className={`field-help ${valid ? "valid" : normalized ? "invalid" : ""}`}>
                {valid ? `Looks good — ${match?.[1]}/${match?.[2]} on main` : normalized ? "Please enter a valid public GitHub URL. Expected github.com/<owner>/<repo>" : "Public repositories only. Paste any GitHub URL — we’ll normalise it."}
              </p>

              <div className="import-fields">
                <div><label className="field-label">Branch</label><select defaultValue="main"><option>main</option><option>develop</option></select><span className="field-caption">Default branch</span></div>
                <div><label className="field-label">Analysis depth</label><div className="segmented">{["Quick","Standard","Deep"].map((item) => <button key={item} className={depth === item ? "active" : ""} onClick={() => setDepth(item)}>{item}</button>)}</div></div>
              </div>

              <div className="option-list">
                <label><input type="checkbox" defaultChecked /><span><b>Security preflight</b><small>Scan source for risky patterns before you begin.</small></span></label>
                <label><input type="checkbox" defaultChecked /><span><b>Include tests & fixtures</b><small>Use tests and sample data to explain intended behavior.</small></span></label>
                <label><input type="checkbox" /><span><b>Find good first issues</b><small>Match repository issues to your readiness.</small></span></label>
              </div>

              {error && <div className="inline-error">{error} <button onClick={() => setError(null)}>Dismiss</button></div>}
              <div className="import-footer">
                <p><FontAwesomeIcon icon={faShieldHalved} /> Read-only clone. Source is deleted after indexing.</p>
                <button data-testid="analyze-button" className="button primary" disabled={!valid} onClick={() => void handleAnalyze()}><span>Analyze repository</span><kbd>⏎</kbd></button>
                <button data-testid="demo-button" className="button ghost" onClick={() => void handleAnalyze(true)}>Use Demo Repository</button>
              </div>
            </div>

            <div className="sample-section">
              <div className="sample-header"><h3>Or start from a sample</h3><button>Browse all</button></div>
              {samples.map((sample) => (
                <div className="sample-row" key={sample.repo}>
                  <div className={`sample-icon ${sample.color}`}><FontAwesomeIcon icon={sample.icon} /></div>
                  <div className="sample-info"><b className="mono">{sample.repo}</b><small>{sample.reason}</small></div>
                  <span className="sample-lang"><i className={sample.color} />{sample.color === "js" ? "JavaScript" : sample.color === "css" ? "Go" : "Python"} <em className="mono">★ {sample.stars}</em></span>
                  <button className="button secondary" onClick={() => { const url = `https://github.com/${sample.repo}`; setUrl(url); void handleAnalyze(false, url); }}>Use</button>
                </div>
              ))}
            </div>
          </section>

          <aside className="import-aside">
            <section className="card">
              <div className="card-header"><h2 className="card-title">Analysis workflow</h2></div>
              <div className="timeline">
                {[["1","Fetch source","Build a file inventory from the selected repository."],["2","Map architecture","Identify entry points and module boundaries."],["3","Security preflight","Surface risky patterns before you make changes."],["4","Build your path","Prepare repository-specific learning guidance."]].map(([n,title,desc]) => (
                  <div className="timeline-row" key={n}><span>{n}</span><div><div><b>{title}</b></div><p>{desc}</p></div></div>
                ))}
              </div>
            </section>
            <section className="card">
              <div className="card-header"><h2 className="card-title">Repository access</h2></div>
              <div className="card-body plan-list">
                <p>Import a public GitHub repository to start an onboarding session. This workspace does not use account sign-in.</p>
              </div>
            </section>
          </aside>
        </div>
      )}

      <section className="recent-section card">
        <div className="card-header"><h2 className="card-title">Recent analyses</h2><button className="button secondary">All statuses</button></div>
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th>Repository</th><th>Status</th><th>Path progress</th><th>Commit</th><th className="right">Last opened</th><th /></tr></thead>
          <tbody>
            {analysis ? (
              <tr>
                <td className="mono"><FontAwesomeIcon icon={faGithub} /> {analysis.repo.owner}/{analysis.repo.name}</td>
                <td><span className="status-pill"><i />Imported</span></td>
                <td className="mono">—</td>
                <td className="mono">—</td>
                <td className="right">Current session</td>
                <td />
              </tr>
            ) : (
              <tr><td colSpan={6} className="recent-empty">No repository analyses yet. Import a repository to get started.</td></tr>
            )}
          </tbody>
        </table></div>
      </section>
    </div>
  );
}
