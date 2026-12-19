import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faMagnifyingGlass, faRotate, faDownload, faXmark, faCopy } from "@fortawesome/free-solid-svg-icons";

export function SecurityPage() {
  const [drawer, setDrawer] = useState(true);
  const findings = [
    ["Medium","Unsanitised innerHTML","script.js:142","Injection","Open"],
    ["Low","Missing Subresource Integrity","index.html:26","Config","Open"],
    ["Low","Broad CSS selector","style.css:88","Config","Acknowledged"],
    ["Low","No CSP meta tag","index.html:7","Config","Open"],
  ];
  return (
    <div className="page security-page">
      <div className="page-header"><div><h1 className="page-title">Security preflight</h1><p className="page-subtitle mono">Scanned 14 files · 3 checks · 9s ago</p></div><div className="header-actions"><button className="button secondary"><FontAwesomeIcon icon={faRotate}/>Re-scan</button><button className="button primary"><FontAwesomeIcon icon={faDownload}/>Export report</button></div></div>
      <section className="card severity-card"><div className="stat-strip"><div className="stat-cell"><div className="stat-label">Critical</div><div className="stat-value">0</div></div><div className="stat-cell"><div className="stat-label">High</div><div className="stat-value">0</div></div><div className="stat-cell"><div className="stat-label">Medium</div><div className="stat-value amber">1</div></div><div className="stat-cell"><div className="stat-label">Low</div><div className="stat-value">3</div></div></div></section>
      <div className="security-toolbar"><div className="segmented severity-filter"><button className="active">All</button><button>Critical</button><button>High</button><button>Medium</button><button>Low</button></div><select><option>Category: All</option><option>Injection</option><option>Secrets</option><option>Config</option></select><label className="canvas-search"><FontAwesomeIcon icon={faMagnifyingGlass}/><input placeholder="Search findings"/></label></div>
      <section className="card findings-card"><div className="table-wrap"><table className="data-table"><thead><tr><th>Severity</th><th>Title</th><th>Location</th><th>Category</th><th>Status</th></tr></thead><tbody>{findings.map((row,i)=><tr key={row[1]} onClick={()=>setDrawer(true)}><td><span className={`status-pill ${row[0]==="Medium"?"amber":"rose"}`}><i/> {row[0]}</span></td><td>{row[1]}</td><td className="mono">{row[2]}</td><td>{row[3]}</td><td>{row[4]}</td></tr>)}</tbody></table></div></section>
      {drawer && <aside className="finding-drawer"><div className="drawer-header"><h2>Finding</h2><button className="icon-button" onClick={()=>setDrawer(false)}><FontAwesomeIcon icon={faXmark}/></button></div><div className="drawer-body"><span className="status-pill amber"><i/>Medium</span><h3>Unsanitised innerHTML</h3><p>Movie titles are inserted into HTML without escaping. A title containing HTML could change the page structure or run unwanted scripts.</p><h4>Source</h4><pre className="code-preview"><code><span>140  const card = document.createElement("article");</span><span className="offending">142  card.innerHTML = &quot;&lt;h2&gt;&quot; + movie.title + &quot;&lt;/h2&gt;&quot;;</span><span>143  grid.appendChild(card);</span></code></pre><h4>Suggested fix</h4><pre className="diff-preview"><code><span className="removed">- card.innerHTML = &quot;&lt;h2&gt;&quot; + movie.title + &quot;&lt;/h2&gt;&quot;;</span><span className="added">+ card.querySelector(&quot;h2&quot;).textContent = movie.title;</span></code></pre><div className="drawer-actions"><button className="button secondary">Ask mentor</button><button className="button secondary">Mark acknowledged</button><button className="button primary" onClick={()=>navigator.clipboard?.writeText("card.querySelector(\"h2\").textContent = movie.title")}><FontAwesomeIcon icon={faCopy}/>Copy fix</button></div></div></aside>}
    </div>
  );
}
