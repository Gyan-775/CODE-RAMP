// client/src/pages/DashboardPage.tsx
// Screen 2: Analysis Dashboard

import { useNavigate } from "react-router-dom";
import { useSessionContext } from "../context/SessionContext.js";
import { MermaidDiagram } from "../components/MermaidDiagram.js";

const ROLE_COLORS: Record<string, string> = {
  entry_point: "bg-purple-100 text-purple-700",
  source: "bg-blue-100 text-blue-700",
  config: "bg-gray-100 text-gray-700",
  test: "bg-green-100 text-green-700",
  docs: "bg-yellow-100 text-yellow-700",
  other: "bg-gray-100 text-gray-500",
};

function SectionCard({
  title,
  icon,
  children,
}: {
  title: string;
  icon: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
        <span>{icon}</span>
        <h2 className="text-sm font-semibold text-gray-800">{title}</h2>
      </div>
      <div className="px-5 py-4">{children}</div>
    </div>
  );
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { analysis } = useSessionContext();

  if (!analysis) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-gray-50">
        <p className="text-gray-500 mb-3">No repository analyzed yet.</p>
        <button
          onClick={() => navigate("/")}
          className="bg-indigo-600 text-white rounded-lg px-4 py-2 text-sm hover:bg-indigo-700"
        >
          Analyze a Repository
        </button>
      </div>
    );
  }

  const { repo, architecture, setup, importantFiles, securityFindings, isDemo } = analysis;

  const highFindings = securityFindings.filter((f) => f.severity === "high").length;
  const medFindings = securityFindings.filter((f) => f.severity === "medium").length;

  return (
    <div className="flex-1 overflow-auto bg-gray-50 p-6">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <h1 className="text-xl font-bold text-gray-900">
                {repo.owner}/{repo.name}
              </h1>
              {isDemo && (
                <span className="text-xs bg-amber-100 text-amber-700 border border-amber-200 rounded-full px-2 py-0.5">
                  Demo
                </span>
              )}
            </div>
            <p className="text-sm text-gray-500">{repo.description ?? "No description"}</p>
            <div className="flex items-center gap-3 mt-2 text-xs text-gray-500">
              {repo.language && <span className="bg-gray-100 rounded px-2 py-0.5">{repo.language}</span>}
              <span>⭐ {repo.stars}</span>
              <span>Branch: {repo.defaultBranch}</span>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              onClick={() => navigate("/security")}
              className="border border-gray-300 text-gray-600 rounded-lg px-3 py-2 text-sm hover:bg-gray-50"
            >
              Security →
            </button>
            <button
              onClick={() => navigate("/mentor")}
              className="bg-indigo-600 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-indigo-700"
            >
              Start Learning →
            </button>
          </div>
        </div>

        {/* Architecture */}
        <SectionCard title="Architecture" icon="🏗️">
          <p className="text-sm text-gray-700 mb-3">{architecture.summary}</p>
          {architecture.layers.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {architecture.layers.map((layer) => (
                <span key={layer} className="text-xs bg-indigo-50 text-indigo-700 border border-indigo-100 rounded px-2 py-1">
                  {layer}
                </span>
              ))}
            </div>
          )}
          {architecture.diagram && (
            <MermaidDiagram chart={architecture.diagram} />
          )}
        </SectionCard>

        {/* Important files */}
        <SectionCard title="Important Files" icon="📁">
          {importantFiles.length === 0 ? (
            <p className="text-sm text-gray-400">No files classified.</p>
          ) : (
            <div className="space-y-2">
              {importantFiles.slice(0, 15).map((f) => (
                <div key={f.path} className="flex items-start gap-3">
                  <span
                    className={`shrink-0 text-xs rounded px-1.5 py-0.5 font-medium ${ROLE_COLORS[f.role] ?? "bg-gray-100 text-gray-500"}`}
                  >
                    {f.role.replace(/_/g, " ")}
                  </span>
                  <code className="text-xs font-mono text-gray-700 flex-1">{f.path}</code>
                  <span className="text-xs text-gray-400 flex-1">{f.reason}</span>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        {/* Setup guide */}
        <SectionCard title="Setup Guide" icon="⚙️">
          {setup.prerequisites.length > 0 && (
            <div className="mb-3">
              <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Prerequisites</p>
              <div className="flex flex-wrap gap-2">
                {setup.prerequisites.map((p) => (
                  <span key={p} className="text-xs bg-gray-100 rounded px-2 py-0.5 text-gray-700">{p}</span>
                ))}
              </div>
            </div>
          )}
          <ol className="space-y-1.5">
            {setup.steps.map((step, i) => (
              <li key={i} className="flex gap-2 text-sm text-gray-700">
                <span className="shrink-0 text-xs bg-indigo-100 text-indigo-600 rounded-full w-5 h-5 flex items-center justify-center font-medium">
                  {i + 1}
                </span>
                <code className="text-xs font-mono flex-1">{step}</code>
              </li>
            ))}
          </ol>
          {setup.notes && <p className="mt-2 text-xs text-gray-500">{setup.notes}</p>}
        </SectionCard>

        {/* Security summary */}
        <SectionCard title="Security Preflight Summary" icon="🛡️">
          <div className="flex items-center gap-4">
            <div className="flex gap-3">
              <div className="text-center">
                <p className="text-2xl font-bold text-red-500">{highFindings}</p>
                <p className="text-xs text-gray-500">High</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-amber-500">{medFindings}</p>
                <p className="text-xs text-gray-500">Medium</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-gray-400">{securityFindings.length}</p>
                <p className="text-xs text-gray-500">Total</p>
              </div>
            </div>
            <button
              onClick={() => navigate("/security")}
              className="ml-auto text-sm text-indigo-600 border border-indigo-200 rounded-lg px-3 py-1.5 hover:bg-indigo-50 transition-colors"
            >
              View Findings →
            </button>
          </div>
          <p className="mt-2 text-xs text-gray-400">
            Potential risks detected by automated checks. This is not a security audit.
          </p>
        </SectionCard>
      </div>
    </div>
  );
}
