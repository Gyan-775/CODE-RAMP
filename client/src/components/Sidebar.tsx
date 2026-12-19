// client/src/components/Sidebar.tsx
// Navigation sidebar for CodeRamp. Shows links to all 8 screens.
// Highlights the active page and gates pages that need an active session.

import { NavLink } from "react-router-dom";
import { useSessionContext } from "../context/SessionContext.js";
import { useTheme } from "../context/ThemeContext.js";

const NAV_ITEMS = [
  { to: "/", label: "Home", icon: "⌂", step: null, requiresSession: false },
  { to: "/dashboard", label: "Understand Codebase", icon: "📊", step: 1, requiresSession: true },
  { to: "/mentor", label: "AI Mentor", icon: "🤖", step: 2, requiresSession: true },
  { to: "/knowledge", label: "Knowledge Map", icon: "🧠", step: 3, requiresSession: true },
  { to: "/roadmap", label: "Learning Roadmap", icon: "🗺️", step: 4, requiresSession: true },
  { to: "/security", label: "Security Preflight", icon: "🛡️", step: 5, requiresSession: true },
  { to: "/contribution", label: "First Contribution", icon: "⚡", step: 6, requiresSession: true },
  { to: "/readiness", label: "Readiness", icon: "🚀", step: 7, requiresSession: true },
];

export function Sidebar() {
  const { analysis, session } = useSessionContext();
  const { theme, setTheme } = useTheme();
  const hasSession = !!(analysis && session);

  return (
    <nav className="flex flex-col w-64 h-screen bg-[#202832] text-gray-100 shrink-0 border-r border-[#303b47]">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-gray-700">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#d9c9a8] text-sm font-black text-[#202832]">C</span>
          <span className="text-xl font-semibold tracking-tight text-white">CodeRamp</span>
        </div>
        <p className="text-xs text-[#aeb8c1] mt-2">A field guide for unfamiliar code.</p>
      </div>

      {/* Session indicator */}
      {hasSession && (
        <div className="mx-3 mt-4 rounded-lg bg-[#293542] border border-[#3a4856] px-3 py-3">
          <p className="text-xs text-indigo-300 font-medium truncate">
            {analysis.repo.owner}/{analysis.repo.name}
          </p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className={`inline-block w-1.5 h-1.5 rounded-full ${
              session.mentor_state === "LEARN" ? "bg-blue-400" :
              session.mentor_state === "CHECK" ? "bg-amber-400" : "bg-emerald-400"
            }`} />
            <p className="text-xs text-indigo-400">
              <span className="text-indigo-200 font-medium">{session.mentor_state}</span>
            </p>
          </div>
        </div>
      )}

      {/* Nav items */}
      <div className="flex-1 px-3 py-4 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const disabled = item.requiresSession && !hasSession;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors
                 ${disabled ? "opacity-35 pointer-events-none cursor-not-allowed" : ""}
                 ${isActive ? "bg-[#5367bd] text-white" : "text-[#c0c9d1] hover:bg-[#2b3742] hover:text-white"}`
              }
              title={disabled ? "Analyze a repository first" : undefined}
              aria-disabled={disabled}
            >
              {item.step !== null && (
                <span className={`shrink-0 text-xs w-4 h-4 rounded-full flex items-center justify-center font-bold ${
                  disabled ? "bg-gray-700 text-gray-500" : "bg-gray-700 text-gray-300"
                }`}>
                  {item.step}
                </span>
              )}
              {item.step === null && <span className="shrink-0">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </div>

      {/* Footer */}
      <div className="px-5 py-4 border-t border-[#303b47]">
        <button
          type="button"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          className="w-full mb-3 flex items-center justify-between rounded-lg border border-[#3a4856] bg-[#293542] px-3 py-2 text-xs text-[#d7dde3] transition-colors hover:bg-[#344452]"
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
        >
          <span>{theme === "dark" ? "Light appearance" : "Dark appearance"}</span>
          <span className={`theme-switch ${theme === "dark" ? "theme-switch-active" : ""}`} aria-hidden="true">
            <span />
          </span>
        </button>
        <p className="text-[11px] text-[#84919c]">Understand · Prove · Ship safely</p>
      </div>
    </nav>
  );
}
