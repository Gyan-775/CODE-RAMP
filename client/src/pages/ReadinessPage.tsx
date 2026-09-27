// client/src/pages/ReadinessPage.tsx
// Screen 8: Readiness Report

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useSessionContext } from "../context/SessionContext.js";
import { getReadinessReport } from "../api/client.js";
import { LoadingSpinner } from "../components/LoadingSpinner.js";
import { ErrorBanner } from "../components/ErrorBanner.js";
import type { ReadinessReport } from "../types/index.js";

const STATE_CONFIG = {
  CONTRIBUTION_READY: {
    color: "text-emerald-700",
    bg: "bg-emerald-50",
    border: "border-emerald-300",
    icon: "🚀",
    label: "CONTRIBUTION READY",
  },
  NEEDS_PRACTICE: {
    color: "text-amber-700",
    bg: "bg-amber-50",
    border: "border-amber-300",
    icon: "📚",
    label: "NEEDS PRACTICE",
  },
  LEARNING: {
    color: "text-blue-700",
    bg: "bg-blue-50",
    border: "border-blue-300",
    icon: "🎓",
    label: "LEARNING",
  },
};

const CONCEPT_LABELS: Record<string, string> = {
  repository_structure: "Repository Structure",
  architecture: "Architecture",
  routing: "Routing",
  authentication: "Authentication",
  business_logic: "Business Logic",
  database: "Database",
  testing: "Testing",
  configuration: "Configuration",
  deployment: "Deployment",
  security: "Security",
};

function ScoreBar({ score, baseline }: { score: number | null; baseline?: number | null }) {
  return (
    <div className="flex items-center gap-3">
      {baseline !== null && baseline !== undefined && (
        <div className="relative h-2 flex-1 rounded-full overflow-hidden bg-gray-200">
          <div
            className="absolute top-0 left-0 h-full rounded-full bg-gray-300"
            style={{ width: `${baseline}%` }}
          />
        </div>
      )}
      <div className="relative h-2 flex-1 rounded-full overflow-hidden bg-gray-200">
        <div
          className={`h-full rounded-full transition-all ${
            score === null ? "w-0" :
            score >= 80 ? "bg-emerald-500" :
            score >= 50 ? "bg-amber-400" :
            "bg-red-400"
          }`}
          style={{ width: score !== null ? `${score}%` : "0%" }}
        />
      </div>
      <span className="text-xs text-gray-600 w-6 text-right">{score ?? "—"}</span>
    </div>
  );
}

export function ReadinessPage() {
  const navigate = useNavigate();
  const { session } = useSessionContext();
  const [report, setReport] = useState<ReadinessReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    getReadinessReport(session.id)
      .then(setReport)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load report"))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadReport(); }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!session) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-gray-50">
        <p className="text-gray-500 mb-3">No active session.</p>
        <button onClick={() => navigate("/")} className="bg-indigo-600 text-white rounded-lg px-4 py-2 text-sm">Go to Home</button>
      </div>
    );
  }

  if (loading) return <div className="flex-1 bg-gray-50"><LoadingSpinner label="Generating readiness report…" /></div>;

  const stateConfig = report ? (STATE_CONFIG[report.state] ?? STATE_CONFIG.LEARNING) : STATE_CONFIG.LEARNING;

  return (
    <div className="flex-1 overflow-auto bg-gray-50 p-6">
      <div className="max-w-3xl mx-auto">
        <div className="mb-5 flex items-start justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Readiness Report</h1>
            <p className="text-xs text-gray-400 mt-0.5">
              Application-generated indicators. Not a formal assessment.
            </p>
          </div>
          <button
            onClick={loadReport}
            className="text-xs border border-gray-300 text-gray-600 rounded px-3 py-1.5 hover:bg-gray-50"
          >
            Refresh
          </button>
        </div>

        {error && <div className="mb-4"><ErrorBanner message={error} onRetry={loadReport} /></div>}

        {report && (
          <div className="space-y-4">
            {/* Final state banner */}
            <div className={`rounded-xl border ${stateConfig.border} ${stateConfig.bg} p-5`}>
              <div className="flex items-center gap-3">
                <span className="text-3xl">{stateConfig.icon}</span>
                <div>
                  <p className={`text-lg font-bold ${stateConfig.color}`}>{stateConfig.label}</p>
                  <p className="text-sm text-gray-600 mt-0.5">{report.reason}</p>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <p className="text-sm text-gray-600">Overall score:</p>
                <p className={`text-2xl font-bold ${stateConfig.color}`}>{report.overallScore}</p>
              </div>
            </div>

            {/* Concept scores */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
              <h2 className="text-sm font-semibold text-gray-700 mb-3">Concept Scores</h2>
              <div className="space-y-3">
                {Object.entries(report.conceptScores).map(([key, score]) => (
                  <div key={key}>
                    <div className="flex items-center justify-between text-xs text-gray-600 mb-1">
                      <span>{CONCEPT_LABELS[key] ?? key}</span>
                    </div>
                    <ScoreBar score={score} />
                  </div>
                ))}
              </div>
            </div>

            {/* Gaps */}
            <div className="grid sm:grid-cols-2 gap-4">
              {/* Resolved */}
              <div className="bg-white rounded-xl border border-emerald-200 shadow-sm p-4">
                <h2 className="text-sm font-semibold text-emerald-700 mb-2">
                  ✓ Gaps Resolved ({report.gapsResolved.length})
                </h2>
                {report.gapsResolved.length === 0 ? (
                  <p className="text-xs text-gray-400">None resolved yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {report.gapsResolved.map((k) => (
                      <span key={k} className="text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 rounded px-2 py-0.5">
                        {CONCEPT_LABELS[k] ?? k}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Remaining */}
              <div className="bg-white rounded-xl border border-red-200 shadow-sm p-4">
                <h2 className="text-sm font-semibold text-red-600 mb-2">
                  ✗ Gaps Remaining ({report.gapsRemaining.length})
                </h2>
                {report.gapsRemaining.length === 0 ? (
                  <p className="text-xs text-gray-400">No remaining gaps — great work!</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {report.gapsRemaining.map((k) => (
                      <span key={k} className="text-xs bg-red-50 text-red-600 border border-red-200 rounded px-2 py-0.5">
                        {CONCEPT_LABELS[k] ?? k}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              {report.state !== "CONTRIBUTION_READY" && (
                <button
                  onClick={() => navigate("/mentor")}
                  className="text-sm bg-indigo-600 text-white rounded-lg px-4 py-2 hover:bg-indigo-700"
                >
                  Continue Learning →
                </button>
              )}
              {report.state === "CONTRIBUTION_READY" && (
                <button
                  onClick={() => navigate("/contribution")}
                  className="text-sm bg-emerald-600 text-white rounded-lg px-4 py-2 hover:bg-emerald-700"
                >
                  View Contribution Task →
                </button>
              )}
              <button
                onClick={() => navigate("/knowledge")}
                className="text-sm border border-gray-300 text-gray-600 rounded-lg px-4 py-2 hover:bg-gray-50"
              >
                Knowledge Map
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
