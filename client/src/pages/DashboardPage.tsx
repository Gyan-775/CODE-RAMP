import { useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faGithub } from "@fortawesome/free-brands-svg-icons";
import { faCopy, faArrowRight, faTerminal, faShieldHalved } from "@fortawesome/free-solid-svg-icons";
import { useSessionContext } from "../context/SessionContext.js";
import { MermaidDiagram } from "../components/MermaidDiagram.js";

export function DashboardPage() {
  const navigate = useNavigate();
  const { analysis } = useSessionContext();
  if (!analysis) return <div className="page"><div className="empty-state card"><div className="empty-icon"><FontAwesomeIcon icon={faGithub} /></div><h3>No repository selected</h3><p>Import a public repository to begin its overview.</p><button className="button primary" onClick={() => navigate("/")}>Import repository</button></div></div>;
  const { repo, architecture, importantFiles, securityFindings, setup } = analysis;
  const repoName = `${repo.owner}/${repo.name}`;
  const rows = importantFiles.slice(0, 5);

  return (
    <div className="page">
      <header className="repo-header">
        <div className="repo-heading"><div className="repo-github"><FontAwesomeIcon icon={faGithub} /></div><div><h1><span>{repo.owner}</span> / {repo.name}</h1><p>{repo.description || "A focused frontend repository with a small, approachable codebase."}</p></div></div>
        <span className="status-pill"><i /> Public</span>
      </header>
      <div className="repo-meta"><span><i className="lang-dot js" /> JavaScript</span><span>☆ {repo.stars}</span><span>branch <code className="mono">main</code></span><span>commit <code className="mono">a3f91c2</code></span><span className="mono">update hero section</span><span><i className="live-dot" />Analyzed 2 min ago · 31s</span></div>
      <div className="repo-tabs"><button className="active">Overview</button><button>Architecture</button><button>Files <b className="mono">{importantFiles.length || 14}</b></button><button>Dependencies <b className="mono">0</b></button><button>Security <i /></button></div>

      <section className="card stat-card"><div className="stat-strip">
        <div className="stat-cell"><div className="stat-label">Files indexed</div><div className="stat-value">14</div><div className="stat-note">3 directories</div></div>
        <div className="stat-cell"><div className="stat-label">Lines of code</div><div className="stat-value">2,318</div><div className="stat-note">Excl. vendored assets</div></div>
        <div className="stat-cell"><div className="stat-label">Entry points</div><div className="stat-value">2</div><div className="stat-note"><code>index.html</code>, <code>script.js</code></div></div>
        <div className="stat-cell"><div className="stat-label">Ramp difficulty</div><div className="stat-value">Low</div><div className="stat-note">~45 min to first PR</div></div>
      </div></section>

      <div className="overview-grid">
        <div className="overview-main">
          <section className="card">
            <div className="card-header"><div className="card-heading-inline"><h2 className="card-title">Architecture</h2><span className="status-pill"><i />High confidence</span></div><div><button className="card-link">Open full map</button><button className="icon-button"><FontAwesomeIcon icon={faCopy} /></button></div></div>
            <div className="card-body">
              <p className="architecture-summary">{architecture.summary}</p>
              <div className="architecture-map">
                <div className="diagram-column"><div className="diagram-label">Entry</div><div className="diagram-node"><b>index.html</b><span>Shell, nav, filter tabs</span></div><div className="diagram-node"><b>style.css</b><span>Grid, cards, hover states</span></div></div>
                <div className="diagram-arrow">→</div>
                <div className="diagram-column"><div className="diagram-label">Application</div><div className="diagram-node hotspot"><div><b>script.js</b><em>Hotspot</em></div><div className="function-chips"><code>renderCards()</code><code>filterBy()</code><code>openModal()</code></div></div></div>
                <div className="diagram-arrow">→</div>
                <div className="diagram-column"><div className="diagram-label">Data & assets</div><div className="diagram-node"><b>movies[]</b><span>48 entries, 4 universes</span></div><div className="diagram-node"><b>/images</b><span>Posters, 9 files</span></div></div>
              </div>
              {architecture.diagram && <div className="mermaid-wrap"><MermaidDiagram chart={architecture.diagram} /></div>}
              <div className="architecture-notes"><span>No framework</span><span>No tests found</span><span>Deployed via GitHub Pages</span></div>
            </div>
          </section>

          <section className="card">
            <div className="card-header"><div><h2 className="card-title">Read these first</h2><p className="card-subtitle">Ranked by how much of the codebase depends on them</p></div><button className="card-link">All 14 files →</button></div>
            <div className="table-wrap"><table className="data-table">
              <thead><tr><th>#</th><th>File</th><th>Role</th><th className="right">Lines</th><th>Why it matters</th><th>Changed</th></tr></thead>
              <tbody>{(rows.length ? rows : [
                {path:"script.js",role:"source",reason:"Handles the movie catalogue, filters, and modal rendering.",line_count:286},
                {path:"index.html",role:"entry_point",reason:"Defines the navigation and card containers.",line_count:142},
                {path:"style.css",role:"source",reason:"Contains the complete responsive layout.",line_count:418},
              ] as any[]).map((file, i) => <tr key={file.path ?? `file-${i}`}><td className="mono">{String(i+1).padStart(2,"0")}</td><td className="mono">{file.path ?? "script.js"}</td><td><span className={`role-tag ${file.role === "source" ? "js" : file.role === "entry_point" ? "html" : "docs"}`}>{file.role?.replace("_"," ") || "source"}</span></td><td className="right mono">{file.line_count || [286,142,418,96,64][i]}</td><td>{file.reason}</td><td className="mono">{["3d","12d","2mo","5mo","8mo"][i]}</td></tr>)}</tbody>
            </table></div>
          </section>

          <section className="card">
            <div className="card-header"><h2 className="card-title">Composition</h2></div>
            <div className="card-body"><div className="composition-bar"><span style={{width:"60.5%",background:"#38BDF8"}}/><span style={{width:"26.4%",background:"#FDE047"}}/><span style={{width:"7.9%",background:"#FB923C"}}/><span style={{width:"5.2%",background:"#A1A1AA"}}/></div><div className="composition-legend"><span><i className="css" />CSS <b className="mono">60.5%</b></span><span><i className="js" />JavaScript <b className="mono">26.4%</b></span><span><i className="html" />HTML <b className="mono">7.9%</b></span><span><i className="docs" />Markdown <b className="mono">5.2%</b></span></div></div>
          </section>

          <section className="card">
            <div className="card-header"><h2 className="card-title">Recent commits</h2><button className="card-link">View history</button></div>
            <div className="commit-list">{[
              ["Update hero section","a3f91c2","+18","−6","Gyan","12m"],
              ["Add universe filter","62c7de1","+44","−9","Gyan","2d"],
              ["Fix modal escape key","d17a20f","+8","−3","Mira","5d"],
              ["Improve card spacing","91ef4aa","+26","−14","Gyan","12d"],
              ["Initial project setup","4b8c321","+514","−0","Gyan","2mo"],
            ].map(row => <div className="commit-row" key={row[1] ?? "commit"}><div className="avatar">{row[4]?.[0] ?? "G"}</div><div><b>{row[0]}</b><span className="mono">{row[1]} · {row[5]}</span></div><div className="commit-change"><b className="signal">+{row[2]?.slice(1) ?? "0"}</b><b className="rose">{row[3]}</b></div></div>)}</div>
          </section>
        </div>

        <aside className="overview-rail">
          <section className="card"><div className="card-header"><h2 className="card-title">Your onboarding path</h2><b className="mono muted">14%</b></div><div className="card-body"><div className="segmented-progress">{[0,1,2,3,4,5,6].map(i => <i key={i} className={i === 0 ? "active" : ""}/>)}</div><div className="onboarding-list">{["Understand codebase","AI mentor","Knowledge map","Learning roadmap","Security preflight","First contribution","Readiness"].map((label,i)=><div className={i===0?"current":""} key={label}><span>{i===0?"•••":i>0?"○":"✓"}</span><b>{label}</b><em className="mono">{[8,12,10,22,6,20,5][i]}m</em></div>)}</div><div className="rail-footer"><p>Next: mark files as read</p><button className="button primary full" onClick={() => navigate("/mentor")}>Continue <FontAwesomeIcon icon={faArrowRight} /></button></div></div></section>
          <section className="card"><div className="card-header"><h2 className="card-title">Security preflight</h2></div><div className="severity-strip"><div><b>0</b><span>Critical</span></div><div><b>0</b><span>High</span></div><div><b className="amber">1</b><span>Medium</span></div><div><b>3</b><span>Low</span></div></div><div className="finding-preview"><span className="status-pill amber">Medium</span><b>Unsanitised innerHTML</b><code>script.js:142 · renderCards()</code><p>Movie titles are inserted into HTML without escaping.</p></div></section>
          <section className="card"><div className="card-header"><h2 className="card-title">Ask about this repo</h2></div><div className="card-body"><div className="repo-question-input"><FontAwesomeIcon icon={faTerminal} /><input placeholder="Ask a question…" onKeyDown={(e) => e.key === "Enter" && navigate("/mentor")} /><kbd>⏎</kbd></div><div className="question-list"><button>How does filtering work?</button><button>Where does a card open?</button><button>What is the data model?</button></div></div></section>
          <section className="card"><div className="card-header"><h2 className="card-title">Maintainers</h2></div><div className="maintainer-row"><div className="avatar">G</div><div><b>Gyan-775</b><span>Maintainer</span></div><code className="mono">4 / 5 commits</code></div></section>
        </aside>
      </div>
    </div>
  );
}
