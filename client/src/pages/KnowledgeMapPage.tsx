import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCode, faMagnifyingGlass, faMinus, faPlus, faExpand, faArrowRight } from "@fortawesome/free-solid-svg-icons";
import { useNavigate } from "react-router-dom";

export function KnowledgeMapPage() {
  const navigate = useNavigate();
  const [selected, setSelected] = useState("script.js");
  const nodes = [
    ["index.html","Entry","142 LOC","unread"],
    ["style.css","Entry","418 LOC","read"],
    ["script.js","Application","286 LOC","hotspot"],
    ["movies[]","Data","48 entries","read"],
  ];
  return (
    <div className="knowledge-layout">
      <div className="knowledge-main">
        <div className="canvas-toolbar"><div className="segmented canvas-view"><button className="active">Graph</button><button>Tree</button><button>List</button></div><select><option>Group by: Layer</option></select><label className="canvas-search"><FontAwesomeIcon icon={faMagnifyingGlass}/><input placeholder="Filter files…"/></label><div className="zoom-controls"><button><FontAwesomeIcon icon={faMinus}/></button><span className="mono">100%</span><button><FontAwesomeIcon icon={faPlus}/></button><button>Fit</button></div></div>
        <div className="knowledge-canvas">
          <div className="canvas-region region-entry"><span>Entry</span><button className={selected==="index.html"?"node selected":""} onClick={()=>setSelected("index.html")}><FontAwesomeIcon icon={faCode}/><b className="mono">index.html</b><small>142 LOC</small></button><button className={selected==="style.css"?"node selected":""} onClick={()=>setSelected("style.css")}><FontAwesomeIcon icon={faCode}/><b className="mono">style.css</b><small>418 LOC</small></button></div>
          <div className="canvas-arrow">→</div>
          <div className="canvas-region region-app"><span>Application</span><button className={selected==="script.js"?"node hotspot selected":"node hotspot"} onClick={()=>setSelected("script.js")}><FontAwesomeIcon icon={faCode}/><b className="mono">script.js</b><small>286 LOC</small><i /></button></div>
          <div className="canvas-arrow">→</div>
          <div className="canvas-region region-data"><span>Data</span><button className={selected==="movies[]"?"node selected":""} onClick={()=>setSelected("movies[]")}><FontAwesomeIcon icon={faCode}/><b className="mono">movies[]</b><small>48 entries</small></button></div>
          <div className="canvas-legend"><span><i className="unread"/>Unread</span><span><i className="read"/>Read</span><span><i className="hotspot"/>Hotspot</span><span><i className="risk"/>Risk</span></div>
        </div>
      </div>
      <aside className="knowledge-inspector"><div className="inspector-header"><h2 className="mono">{selected}</h2><span className={`role-tag ${selected==="script.js"?"js":selected==="style.css"?"css":"html"}`}>{selected==="movies[]"?"data":selected==="style.css"?"styles":"source"}</span></div><div className="inspector-body"><dl><div><dt>Lines</dt><dd className="mono">{selected==="script.js"?"286":selected==="style.css"?"418":"142"}</dd></div><div><dt>Changed</dt><dd className="mono">3d ago</dd></div></dl><h3>Imports</h3><div className="inspector-links"><code>movies.js</code><code>style.css</code></div><h3>Imported by</h3><div className="inspector-links"><code>index.html</code></div><h3>Exports / functions</h3><div className="function-list"><button><code>renderCards()</code><span className="mono">118</span></button><button><code>filterBy()</code><span className="mono">164</span></button><button><code>openModal()</code><span className="mono">201</span></button></div><p className="inspector-summary">This file owns the catalogue, filtering, and modal lifecycle. Start with renderCards() before changing card markup.</p><button className="button secondary full" onClick={()=>navigate("/mentor")}>Open in mentor</button><button className="button primary full" onClick={()=>navigate("/roadmap")}>Mark as understood</button></div></aside>
    </div>
  );
}
