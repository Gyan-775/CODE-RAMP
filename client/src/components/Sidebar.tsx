// client/src/components/Sidebar.tsx
// Navigation sidebar for CodeRamp. Shows links to all 8 screens.
// Highlights the active page and gates pages that need an active session.

import { NavLink } from "react-router-dom";
import { useSessionContext } from "../context/SessionContext.js";

const NAV_ITEMS = [
  { to: "/", label: "Home", icon: "🏠", step: null, requiresSession: false },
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
  const hasSession = !!(analysis && session);

  return (
    <nav className="flex flex-col w-60 min-h-screen bg-gray-900 text-gray-100 shrink-0">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-gray-700">
        <span className="text-xl font-bold text-white">CodeRamp</span>
        <p className="text-xs text-gray-400 mt-0.5">Codebase Onboarding</p>
      </div>

      {/* Session indicator */}
      {hasSession && (
        <div className="mx-3 mt-3 rounded-lg bg-indigo-900 border border-indigo-700 px-3 py-2">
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
                 ${isActive ? "bg-indigo-600 text-white" : "text-gray-300 hover:bg-gray-800 hover:text-white"}`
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
      <div className="px-5 py-3 border-t border-gray-700">
        <p className="text-xs text-gray-500">IBM Bob 2.0 Hackathon</p>
      </div>
    </nav>
  );
}
