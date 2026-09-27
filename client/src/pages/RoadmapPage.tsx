// client/src/pages/RoadmapPage.tsx
// Screen 6: Learning Roadmap

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useSessionContext } from "../context/SessionContext.js";
import { getProgress, getGaps } from "../api/client.js";
import { LoadingSpinner } from "../components/LoadingSpinner.js";
import { ErrorBanner } from "../components/ErrorBanner.js";
import type { KnowledgeConcept, KnowledgeGap } from "../types/index.js";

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

function nextAction(concept: KnowledgeConcept, openGapKeys: Set<string>): string {
  if (concept.current_score === null) return "Assess this concept in Check mode";
  if (openGapKeys.has(concept.concept_key)) return "Resolve open gap — re-test in Check mode";
  if ((concept.current_score ?? 0) < 50) return "Study and re-test — score is below 50";
  if ((concept.current_score ?? 0) < 70) return "Practice more — score needs to reach 70 for readiness";
  return "✓ No action needed";
}

export function RoadmapPage() {
  const navigate = useNavigate();
  const { session } = useSessionContext();
  const [concepts, setConcepts] = useState<KnowledgeConcept[]>([]);
  const [openGaps, setOpenGaps] = useState<KnowledgeGap[]>([]);
  const [overallScore, setOverallScore] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    setLoading(true);
    Promise.all([getProgress(session.id), getGaps(session.id)])
      .then(([prog, gapData]) => {
        // Sort weakest first (null treated as 0)
        const sorted = [...prog.concepts].sort(
          (a, b) => (a.current_score ?? 0) - (b.current_score ?? 0),
        );
        setConcepts(sorted);
        setOverallScore(prog.overallScore);
        setOpenGaps(gapData.openGaps);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load roadmap"))
      .finally(() => setLoading(false));
  }, [session]);

  if (!session) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-gray-50">
        <p className="text-gray-500 mb-3">No active session.</p>
        <button onClick={() => navigate("/")} className="bg-indigo-600 text-white rounded-lg px-4 py-2 text-sm">Go to Home</button>
      </div>
    );
  }

  if (loading) return <div className="flex-1 bg-gray-50"><LoadingSpinner label="Loading roadmap…" /></div>;

  const openGapKeys = new Set(openGaps.map((g) => g.concept_key));
  const understood = concepts.filter((c) => (c.current_score ?? 0) >= 70).length;

  return (
    <div className="flex-1 overflow-auto bg-gray-50 p-6">
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="mb-5">
          <h1 className="text-xl font-bold text-gray-900">Learning Roadmap</h1>
          <p className="text-sm text-gray-500 mt-0.5">Concepts ordered by priority — weakest first.</p>
        </div>

        {error && <div className="mb-4"><ErrorBanner message={error} /></div>}

        {/* Progress summary */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 mb-5">
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm font-medium text-gray-700">Overall Progress</p>
            <p className="text-sm font-bold text-indigo-600">{understood}/{concepts.length} concepts ≥ 70</p>
          </div>
          <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-indigo-500 rounded-full transition-all"
              style={{ width: concepts.length > 0 ? `${(understood / concepts.length) * 100}%` : "0%" }}
            />
          </div>
          <p className="text-xs text-gray-400 mt-1">Overall score: {overallScore}</p>
        </div>

        {/* Concept roadmap items */}
        <div className="space-y-3">
          {concepts.map((c, i) => {
            const score = c.current_score;
            const hasGap = openGapKeys.has(c.concept_key);
            const action = nextAction(c, openGapKeys);
            const isComplete = score !== null && score >= 70 && !hasGap;

            return (
              <div
                key={c.concept_key}
                className={`bg-white rounded-xl border shadow-sm p-4 flex items-start gap-4 ${
                  hasGap ? "border-red-200" : isComplete ? "border-emerald-200" : "border-gray-200"
                }`}
              >
                {/* Priority number */}
                <div className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                  isComplete ? "bg-emerald-100 text-emerald-700" : hasGap ? "bg-red-100 text-red-600" : "bg-gray-100 text-gray-600"
                }`}>
                  {isComplete ? "✓" : i + 1}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <p className="font-medium text-sm text-gray-800">
                      {CONCEPT_LABELS[c.concept_key] ?? c.concept_key}
                    </p>
                    {hasGap && (
                      <span className="text-xs bg-red-100 text-red-600 rounded px-1.5 py-0.5">Open Gap</span>
                    )}
                  </div>

                  {/* Score bar */}
                  <div className="flex items-center gap-2 mt-1">
                    <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          isComplete ? "bg-emerald-400" : hasGap ? "bg-red-400" : "bg-indigo-400"
                        }`}
                        style={{ width: score !== null ? `${score}%` : "0%" }}
                      />
                    </div>
                    <span className="text-xs text-gray-500 shrink-0">{score ?? "—"}</span>
                  </div>

                  <p className="mt-1 text-xs text-gray-500">{action}</p>
                </div>

                {!isComplete && (
                  <button
                    onClick={() => navigate("/mentor")}
                    className="shrink-0 text-xs bg-indigo-50 text-indigo-600 border border-indigo-200 rounded-lg px-2 py-1 hover:bg-indigo-100"
                  >
                    Practice
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {concepts.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-400 text-sm">No concepts to show yet.</p>
            <button onClick={() => navigate("/mentor")} className="mt-3 text-sm text-indigo-600 underline">
              Start with the AI Mentor
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
