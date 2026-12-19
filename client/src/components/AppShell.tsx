import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faBell, faChevronDown, faCircleCheck, faGear, faLock,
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
  const { analysis, session } = useSessionContext();
  const { theme, setTheme } = useTheme();
  const repoName = analysis?.repo.name ?? "universe-flix";
  const owner = analysis?.repo.owner ?? "Gyan-775";
  const activeIndex = Math.max(0, WORKSPACE_STEPS.findIndex((step) => step.path === location.pathname));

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

  useEffect(() => {
    let frame = 0;
    const updateCursor = (event: PointerEvent) => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        document.documentElement.style.setProperty("--cursor-x", `${event.clientX}px`);
        document.documentElement.style.setProperty("--cursor-y", `${event.clientY}px`);
      });
    };
    window.addEventListener("pointermove", updateCursor, { passive: true });
    return () => {
      window.removeEventListener("pointermove", updateCursor);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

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
        <div className="ambient-crosshair" />
        <div className="ambient-track"><i /><i /><i /></div>
      </div>
      {mobileOpen && <button className="app-backdrop" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />}
      <aside className={`app-sidebar ${mobileOpen ? "app-sidebar-open" : ""}`}>
        <div className="workspace-switcher">
          <div className="workspace-mark">C</div>
          <div className="min-w-0 flex-1">
            <div className="workspace-name">CodeRamp</div>
            <div className="workspace-user">Gyan&apos;s workspace</div>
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
            <NavLink to="/dashboard" className="sidebar-row"><FontAwesomeIcon icon={faGithub} /><span>Repositories</span><b className="mono">4</b></NavLink>
            <NavLink to="/roadmap" className="sidebar-row"><FontAwesomeIcon icon={faClockRotateLeft} /><span>Activity</span></NavLink>
          </div>

          <div className="sidebar-section repo-section">
            <div className="sidebar-label repo-label"><span>{repoName}</span><b className="mono">{activeIndex + 1}/7</b></div>
            {WORKSPACE_STEPS.map((step, index) => {
              const disabled = !analysis && index > 0;
              const done = !!analysis && index < activeIndex;
              const current = index === activeIndex;
              return (
                <NavLink
                  key={step.path}
                  to={step.path}
                  className={`step-row ${current ? "step-current" : ""} ${disabled ? "step-disabled" : ""}`}
                  aria-disabled={disabled}
                  onClick={(event) => disabled && event.preventDefault()}
                >
                  {done ? (
                    <FontAwesomeIcon className="step-done" icon={faCircleCheck} />
                  ) : disabled ? (
                    <FontAwesomeIcon className="step-lock" icon={faLock} />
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
          </div>
          {location.pathname === "/mentor" && (
            <div className="sidebar-section mentor-thread-list">
              <div className="sidebar-label">
                <span>Mentor threads</span>
                <button className="sidebar-thread-add" aria-label="New mentor thread"><FontAwesomeIcon icon={faPlus} /></button>
              </div>
              <button className="mentor-thread-row current"><b>Universe-Flix review</b><span className="mono">Today · 4 messages</span></button>
              <button className="mentor-thread-row"><b>Entry-point tracing</b><span className="mono">Yesterday · 8 messages</span></button>
            </div>
          )}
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
          <div className="user-row">
            <div className="avatar">G</div>
            <div className="min-w-0 flex-1"><b>Gyan</b><span>Free plan</span></div>
          </div>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><FontAwesomeIcon icon={faBars} /></button>
            <div className="breadcrumb">
              <span>Gyan&apos;s workspace</span><b>/</b>
              {location.pathname === "/mentor" ? (
                <>
                  <strong>{repoName}</strong><b>/</b><span>Mentor</span>
                </>
              ) : (
                <>
                  <span>{owner}</span><b>/</b><strong>{repoName}</strong>
                </>
              )}
            </div>
          </div>
          <div className="topbar-actions">
            {location.pathname === "/mentor" ? (
              <>
                <span className="status-pill sky mentor-grounded"><i />Grounded in 14 files</span>
                <button className="button ghost topbar-reanalyze"><span>Save thread</span></button>
                <button className="button secondary topbar-share"><span>Export</span></button>
                <button className="button primary" onClick={() => navigate("/mentor")}><FontAwesomeIcon icon={faPlus} /><span>New thread</span></button>
              </>
            ) : (
              <>
                <button className="button ghost topbar-reanalyze"><FontAwesomeIcon icon={faRotate} /><span>Re-analyze</span></button>
                <button className="button secondary topbar-share"><FontAwesomeIcon icon={faShareNodes} /><span>Share</span></button>
                <button className="button primary" onClick={() => navigate("/mentor")}><span>Start learning</span><FontAwesomeIcon icon={faArrowRight} /></button>
              </>
            )}
            <button className="icon-button unread" aria-label="Notifications"><FontAwesomeIcon icon={faBell} /><i /></button>
          </div>
        </header>
        <main className="app-content">{children}</main>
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
