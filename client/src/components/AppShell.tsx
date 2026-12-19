import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faBell, faChevronDown, faCircleCheck, faGear,
  faMagnifyingGlass, faPlus, faRotate, faShareNodes, faArrowRight,
  faBars, faXmark, faSun, faMoon, faDesktop,
  faCodeBranch, faClockRotateLeft,
} from "@fortawesome/free-solid-svg-icons";
import { faCircle } from "@fortawesome/free-regular-svg-icons";
import { faGithub } from "@fortawesome/free-brands-svg-icons";
import { useSessionContext } from "../context/SessionContext.js";
import { useTheme } from "../context/ThemeContext.js";

const WORKSPACE_STEPS = [
  { path: "/dashboard", label: "Understand codebase" },
  { path: "/mentor", label: "AI mentor" },
  { path: "/knowledge", label: "Knowledge map" },
  { path: "/roadmap", label: "Learning roadmap" },
  { path: "/security", label: "Security preflight", warning: true },
  { path: "/contribution", label: "First contribution" },
  { path: "/readiness", label: "Readiness" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const location = useLocation();
  const navigate = useNavigate();
  const { analysis } = useSessionContext();
  const { theme, setTheme } = useTheme();
  const activeAnalysis = location.pathname === "/" ? null : analysis;
  const repository = activeAnalysis?.repo;
  const repoLabel = repository ? `${repository.owner}/${repository.name}` : null;
  const currentStep = WORKSPACE_STEPS.findIndex((step) => step.path === location.pathname);
  const activeIndex = Math.max(0, currentStep);
  const pageLabel = WORKSPACE_STEPS[currentStep]?.label ?? "Import repository";

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
      }
      if (event.key === "Escape") setPaletteOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const commands = [
    { label: "New analysis", path: "/" },
    { label: "Understand codebase", path: "/dashboard" },
    { label: "AI mentor", path: "/mentor" },
    { label: "Knowledge map", path: "/knowledge" },
    { label: "Learning roadmap", path: "/roadmap" },
    { label: "Security preflight", path: "/security" },
    { label: "First contribution", path: "/contribution" },
    { label: "Readiness", path: "/readiness" },
  ].filter((command) => command.label.toLowerCase().includes(paletteQuery.toLowerCase()));

  return (
    <div className="app-shell">
      <div className="app-ambient" aria-hidden="true">
        <div className="ambient-focus" />
        <div className="ambient-track"><i /><i /><i /></div>
      </div>
      {mobileOpen && <button className="app-backdrop" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />}
      <aside className={`app-sidebar ${mobileOpen ? "app-sidebar-open" : ""}`}>
        <div className="workspace-switcher">
          <div className="workspace-mark">C</div>
          <div className="min-w-0 flex-1">
            <div className="workspace-name">CodeRamp</div>
            <div className="workspace-user">Workspace</div>
          </div>
          <FontAwesomeIcon icon={faChevronDown} />
        </div>

        <button className="search-trigger" onClick={() => setPaletteOpen(true)}>
          <span><FontAwesomeIcon icon={faMagnifyingGlass} /> Search or jump to…</span>
          <kbd>⌘K</kbd>
        </button>

        <nav className="sidebar-nav">
          <div className="sidebar-section">
            <div className="sidebar-label">Workspace</div>
            <NavLink to="/" className="sidebar-row"><FontAwesomeIcon icon={faPlus} /><span>New analysis</span></NavLink>
            <NavLink to="/dashboard" className="sidebar-row"><FontAwesomeIcon icon={faGithub} /><span>Repositories</span></NavLink>
            <NavLink to="/roadmap" className="sidebar-row"><FontAwesomeIcon icon={faClockRotateLeft} /><span>Activity</span></NavLink>
          </div>

          <div className="sidebar-section repo-section">
            {activeAnalysis ? (
              <>
                <div className="sidebar-label repo-label"><span>{repository?.name}</span><b className="mono">{activeIndex + 1}/7</b></div>
                {WORKSPACE_STEPS.map((step, index) => {
                  const done = index < activeIndex;
                  const current = currentStep === index;
                  return (
                    <NavLink
                      key={step.path}
                      to={step.path}
                      className={`step-row ${current ? "step-current" : ""}`}
                    >
                      {done ? (
                        <FontAwesomeIcon className="step-done" icon={faCircleCheck} />
                      ) : current ? (
                        <span className="step-ring step-ring-current" />
                      ) : (
                        <FontAwesomeIcon className="step-open" icon={faCircle} />
                      )}
                      <span>{step.label}</span>
                      {step.warning && <i className="step-warning" />}
                    </NavLink>
                  );
                })}
              </>
            ) : (
              <>
                <div className="sidebar-label">No repository selected</div>
                <NavLink to="/" className="sidebar-row"><FontAwesomeIcon icon={faPlus} /><span>Import repository</span></NavLink>
              </>
            )}
          </div>
        </nav>

        <div className="sidebar-footer">
          <div className="theme-row">
            <span>Theme</span>
            <div className="theme-segments" aria-label="Theme">
              <button className={theme === "light" ? "active" : ""} onClick={() => setTheme("light")} title="Light"><FontAwesomeIcon icon={faSun} /></button>
              <button className={theme === "dark" ? "active" : ""} onClick={() => setTheme("dark")} title="Dark"><FontAwesomeIcon icon={faMoon} /></button>
              <button className={theme === "system" ? "active" : ""} onClick={() => setTheme("system")} title="System"><FontAwesomeIcon icon={faDesktop} /></button>
            </div>
          </div>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><FontAwesomeIcon icon={faBars} /></button>
            <div className="breadcrumb">
              <span>Workspace</span><b>/</b>
              {repoLabel && location.pathname === "/mentor" ? (
                <>
                  <strong>{repoLabel}</strong><b>/</b><span>Mentor</span>
                </>
              ) : repoLabel ? (
                <>
                  <strong>{repoLabel}</strong><b>/</b><span>{pageLabel}</span>
                </>
              ) : (
                <strong>{location.pathname === "/" ? "Import repository" : "No repository selected"}</strong>
              )}
            </div>
          </div>
          <div className="topbar-actions">
            {activeAnalysis && location.pathname === "/mentor" ? (
              <>
                <span className="status-pill sky mentor-grounded"><i />Grounded in {activeAnalysis.importantFiles.length} classified files</span>
                <button className="button ghost topbar-reanalyze"><span>Save thread</span></button>
                <button className="button secondary topbar-share"><span>Export</span></button>
                <button className="button primary" onClick={() => navigate("/mentor")}><FontAwesomeIcon icon={faPlus} /><span>New thread</span></button>
              </>
            ) : activeAnalysis ? (
              <>
                <button className="button ghost topbar-reanalyze"><FontAwesomeIcon icon={faRotate} /><span>Re-analyze</span></button>
                <button className="button secondary topbar-share"><FontAwesomeIcon icon={faShareNodes} /><span>Share</span></button>
                <button className="button primary" onClick={() => navigate("/mentor")}><span>Start learning</span><FontAwesomeIcon icon={faArrowRight} /></button>
              </>
            ) : location.pathname !== "/" ? (
              <button className="button primary" onClick={() => navigate("/")}>Import repository</button>
            ) : null}
            {activeAnalysis && (
              <button className="icon-button unread" aria-label="Notifications"><FontAwesomeIcon icon={faBell} /><i /></button>
            )}
          </div>
        </header>
        <main className="app-content">
          {analysis || location.pathname === "/" ? children : (
            <div className="page">
              <div className="empty-state card">
                <div className="empty-icon"><FontAwesomeIcon icon={faGithub} /></div>
                <h3>No repository selected</h3>
                <p>Import a repository to explore its codebase and start learning.</p>
                <button className="button primary" onClick={() => navigate("/")}>Import repository</button>
              </div>
            </div>
          )}
        </main>
      </div>

      {paletteOpen && (
        <div className="palette-backdrop" onMouseDown={() => setPaletteOpen(false)}>
          <div className="command-palette" onMouseDown={(event) => event.stopPropagation()}>
            <div className="palette-input">
              <FontAwesomeIcon icon={faMagnifyingGlass} />
              <input autoFocus value={paletteQuery} onChange={(event) => setPaletteQuery(event.target.value)} placeholder="Search CodeRamp…" />
              <button onClick={() => setPaletteOpen(false)}><FontAwesomeIcon icon={faXmark} /></button>
            </div>
            <div className="palette-results">
              {commands.map((command) => (
                <button key={command.path} onClick={() => { setPaletteOpen(false); navigate(command.path); }}>
                  <FontAwesomeIcon icon={faCodeBranch} /><span>{command.label}</span><kbd>↵</kbd>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
