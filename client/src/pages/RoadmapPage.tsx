import { useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faLock, faCheck, faArrowRight } from "@fortawesome/free-solid-svg-icons";

export function RoadmapPage() {
  const navigate = useNavigate();
  const modules = [
    ["01","Repository orientation","Find the entry point and understand the app shell","8 min","Done"],
    ["02","Rendering pipeline","Trace movies[] through renderCards()","10 min","In progress"],
    ["03","Filtering and navigation","Understand filterBy() and active states","9 min","Locked"],
    ["04","Modal behavior","Follow openModal() and keyboard handling","8 min","Locked"],
    ["05","Responsive styles","Map style.css breakpoints and layout rules","7 min","Locked"],
    ["06","Safe first change","Apply a small change and verify it","10 min","Locked"],
  ];
  return (
    <div className="page roadmap-page">
      <div className="page-header"><div><h1 className="page-title">Learning roadmap</h1><p className="page-subtitle">6 modules · ~52 min</p></div><div className="roadmap-progress"><div><span className="mono">2/6</span><div className="progress-track"><span style={{width:"33%"}}/></div></div></div></div>
      <div className="roadmap-grid">
        <main className="roadmap-main">
          {modules.map((module,index)=>(
            <article className={`module-card ${module[4]==="In progress"?"expanded":module[4]==="Locked"?"locked":""}`} key={module[0]}>
              <div className="module-timeline"><span className="mono">{module[0]}</span></div>
              <div className="module-content"><div className="module-heading"><div><h2>{module[1]}</h2><p>{module[2]}</p></div><div className="module-meta"><em className="mono">{module[3]}</em><span className={`status-pill ${module[4]==="Done"?"":module[4]==="In progress"?"sky":""}`}>{module[4]==="Locked"&&<FontAwesomeIcon icon={faLock}/>}<i/> {module[4]}</span></div></div>
                {module[4]==="In progress" && <><div className="module-checklist"><label><input type="checkbox" defaultChecked/><span>Read <code className="inline-code">index.html:20–48</code></span></label><label><input type="checkbox"/><span>Trace <code className="inline-code">renderCards()</code> in <code className="inline-code">script.js:118</code></span></label><label><input type="checkbox"/><span>Explain the card lifecycle in the mentor</span></label></div><button className="button primary" onClick={()=>navigate("/mentor")}>Continue <FontAwesomeIcon icon={faArrowRight}/></button></>}
              </div>
            </article>
          ))}
        </main>
        <aside className="roadmap-rail"><section className="card"><div className="card-header"><h2 className="card-title">Skills you'll gain</h2></div><div className="card-body skill-tags"><span>DOM traversal</span><span>Data rendering</span><span>Event handlers</span><span>CSS grid</span><span>Security review</span></div></section><section className="card"><div className="card-header"><h2 className="card-title">Quiz score so far</h2></div><div className="card-body rail-stat"><b className="mono">78%</b><div className="progress-track"><span style={{width:"78%"}}/></div></div></section><section className="card"><div className="card-header"><h2 className="card-title">Time spent today</h2></div><div className="card-body rail-stat"><b className="mono">18:42</b></div></section></aside>
      </div>
    </div>
  );
}
