import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faGithub } from "@fortawesome/free-brands-svg-icons";
import { faCopy, faArrowRight } from "@fortawesome/free-solid-svg-icons";

export function ContributionPage() {
  const [started,setStarted]=useState(true);
  const tasks=[
    ["Fix outdated npm start step in README.md","Documentation","~15 min","beginner"],
    ["Escape movie titles in renderCards()","Security","~35 min","intermediate"],
    ["Add keyboard hint to card modal","Accessibility","~25 min","beginner"],
  ];
  return (
    <div className="page">
      <div className="page-header"><div><h1 className="page-title">Make your first change</h1><p className="page-subtitle">Pick a small, safe task. CodeRamp checks it before you open a PR.</p></div></div>
      <div className="contribution-steps"><div className="done"><i>✓</i><span>Pick a task</span></div><div className="current"><i>2</i><span>Make the change</span></div><div><i>3</i><span>Pre-PR check</span></div><div><i>4</i><span>Open PR</span></div></div>
      <div className="contribution-grid"><main>
        <section className="card"><div className="card-header"><h2 className="card-title">Suggested tasks</h2></div><div className="task-list">{tasks.map((task,i)=><article className="task-card" key={task[0]}><div className="task-main"><div><h3>{task[0]}</h3><div className="task-meta"><span className={`role-tag ${i===1?"js":"docs"}`}>{task[1]}</span><span className="mono">{task[2]}</span></div></div><div className="difficulty"><span className="mono">{task[3]}</span><i/><i/><i/><i/></div></div><button className="button secondary" onClick={()=>setStarted(true)}>Start</button></article>)}</div></section>
        {started&&<section className="card active-task"><div className="card-header"><h2 className="card-title">Escape movie titles in renderCards()</h2><span className="status-pill sky"><i/>In progress</span></div><div className="card-body"><div className="task-checklist"><label><input type="checkbox" defaultChecked/><span>Open <code className="inline-code">script.js:118</code></span></label><label><input type="checkbox"/><span>Replace HTML string insertion with <code className="inline-code">textContent</code></span></label><label><input type="checkbox"/><span>Add a regression case for <code className="inline-code">&lt;script&gt;</code></span></label><label><input type="checkbox"/><span>Run the existing browser smoke check</span></label></div></div></section>}
      </main><aside className="contribution-rail"><section className="card"><div className="card-header"><h2 className="card-title">Pre-PR check</h2></div><div className="check-list"><div><b>Lint</b><span className="signal">✓ Passed</span></div><div><b>No new security findings</b><span className="signal">✓ Passed</span></div><div><b>Touches expected files</b><span className="amber">⚠ 1 extra</span></div></div></section><section className="card"><div className="card-header"><h2 className="card-title">PR description</h2><button className="icon-button"><FontAwesomeIcon icon={faCopy}/></button></div><div className="card-body"><textarea className="pr-description" defaultValue={"## Summary\n- Escape user-facing movie titles before rendering\n- Preserve card markup and event handlers\n\n## Verification\n- Opened universe modal\n- Tested a title containing HTML"} /></div></section><button className="button primary full"><FontAwesomeIcon icon={faGithub}/>Open pull request on GitHub</button></aside></div>
    </div>
  );
}
