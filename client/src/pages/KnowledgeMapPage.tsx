import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCode, faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
import { useSessionContext } from "../context/SessionContext.js";

export function KnowledgeMapPage() {
  const navigate = useNavigate();
  const { analysis } = useSessionContext();
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const files = analysis?.importantFiles ?? [];
  const visibleFiles = useMemo(
    () => files.filter((file) => `${file.path} ${file.role} ${file.reason}`.toLowerCase().includes(query.toLowerCase())),
    [files, query],
  );
  const selectedFile = files.find((file) => file.path === selectedPath) ?? files[0] ?? null;

  if (!analysis) {
    return (
      <div className="page">
        <div className="empty-state card">
          <h3>No repository selected</h3>
          <p>Import a repository to map its classified files.</p>
          <button className="button primary" onClick={() => navigate("/")}>Import repository</button>
        </div>
      </div>
    );
  }

  return (
    <div className="knowledge-layout">
      <div className="knowledge-main">
        <div className="canvas-toolbar">
          <strong>{analysis.repo.owner}/{analysis.repo.name}</strong>
          <label className="canvas-search">
            <FontAwesomeIcon icon={faMagnifyingGlass} />
            <input placeholder="Filter files…" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
        </div>
        <div className="knowledge-canvas">
          <div className="canvas-region">
            <span>Classified files · {visibleFiles.length}</span>
            {visibleFiles.map((file) => (
              <button
                key={file.path}
                className={`node ${selectedFile?.path === file.path ? "selected" : ""}`}
                onClick={() => setSelectedPath(file.path)}
              >
                <FontAwesomeIcon icon={faCode} />
                <b className="mono">{file.path}</b>
                <small>{file.role.replace("_", " ")}</small>
              </button>
            ))}
            {visibleFiles.length === 0 && <p>No classified files match this filter.</p>}
          </div>
        </div>
      </div>
      <aside className="knowledge-inspector">
        {selectedFile ? (
          <>
            <div className="inspector-header">
              <h2 className="mono">{selectedFile.path}</h2>
              <span className="role-tag">{selectedFile.role.replace("_", " ")}</span>
            </div>
            <div className="inspector-body">
              <h3>Why it matters</h3>
              <p>{selectedFile.reason}</p>
              <h3>Architecture summary</h3>
              <p>{analysis.architecture.summary}</p>
              <button className="button secondary full" onClick={() => navigate("/mentor")}>Open in mentor</button>
            </div>
          </>
        ) : (
          <div className="inspector-body"><p>No important files were returned for this repository.</p></div>
        )}
      </aside>
    </div>
  );
}
