// client/src/pages/KnowledgeMapPage.tsx
// Screen 4: Knowledge Gap Map

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useSessionContext } from "../context/SessionContext.js";
import { getProgress } from "../api/client.js";
import { KnowledgeConceptCard } from "../components/KnowledgeConceptCard.js";
import { LoadingSpinner } from "../components/LoadingSpinner.js";
import { ErrorBanner } from "../components/ErrorBanner.js";
import type { KnowledgeConcept } from "../types/index.js";

export function KnowledgeMapPage() {
  const navigate = useNavigate();
  const { session } = useSessionContext();
  const [concepts, setConcepts] = useState<KnowledgeConcept[]>([]);
  const [overallScore, setOverallScore] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    setLoading(true);
    getProgress(session.id)
      .then((data) => {
        setConcepts(data.concepts);
        setOverallScore(data.overallScore);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load knowledge data"))
      .finally(() => setLoading(false));
  }, [session]);

  const handlePractice = (conceptKey: string) => {
    void conceptKey; // navigate to mentor with context
    navigate("/mentor");
  };

  if (!session) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-gray-50">
        <p className="text-gray-500 mb-3">No active session.</p>
        <button onClick={() => navigate("/")} className="bg-indigo-600 text-white rounded-lg px-4 py-2 text-sm">Go to Home</button>
      </div>
    );
  }

  if (loading) return <div className="flex-1 bg-gray-50"><LoadingSpinner label="Loading knowledge map…" /></div>;
  if (error) return <div className="flex-1 bg-gray-50 p-6"><ErrorBanner message={error} onRetry={() => window.location.reload()} /></div>;

  const assessed = concepts.filter((c) => c.current_score !== null).length;

  return (
    <div className="flex-1 overflow-auto bg-gray-50 p-6">
      <div className="max-w-3xl mx-auto">
        {/* Header */}
        <div className="mb-5">
          <h1 className="text-xl font-bold text-gray-900">Knowledge Map</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Application-generated onboarding indicators. Not a formal assessment.
          </p>
        </div>

        {/* Overall progress */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 mb-5">
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm font-medium text-gray-700">Overall Score</p>
            <span className="text-2xl font-bold text-indigo-600">{overallScore}</span>
          </div>
          <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-indigo-500 rounded-full transition-all"
              style={{ width: `${overallScore}%` }}
            />
          </div>
          <p className="text-xs text-gray-400 mt-1">
            {assessed} of {concepts.length} concepts assessed
          </p>
        </div>

        {/* Concept grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {concepts.map((c) => (
            <KnowledgeConceptCard
              key={c.concept_key}
              concept={c}
              onPractice={handlePractice}
              showBaseline
            />
          ))}
        </div>

        {concepts.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-400 text-sm">No concepts assessed yet.</p>
            <button onClick={() => navigate("/mentor")} className="mt-3 text-sm text-indigo-600 underline">
              Start learning in the Mentor
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
