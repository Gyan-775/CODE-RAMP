// client/src/pages/ContributionPage.tsx
// Screen 7: First Contribution Task

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useSessionContext } from "../context/SessionContext.js";
import {
  generateContributionTask,
  getContributionTask,
  runPreContributionCheck,
} from "../api/client.js";
import { LoadingSpinner } from "../components/LoadingSpinner.js";
import { ErrorBanner } from "../components/ErrorBanner.js";
import { SecurityFindingCard } from "../components/SecurityFindingCard.js";
import type { ContributionTaskRow, PreContributionResult } from "../types/index.js";

function FileChip({ path }: { path: string }) {
  return (
    <code className="inline-block text-xs font-mono bg-gray-100 border border-gray-200 rounded px-2 py-0.5 text-gray-700">
      {path}
    </code>
  );
}

export function ContributionPage() {
  const navigate = useNavigate();
  const { session, analysis } = useSessionContext();
  const [task, setTask] = useState<ContributionTaskRow | null>(null);
  const [preCheck, setPreCheck] = useState<PreContributionResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Try to load existing task on mount
  useEffect(() => {
    if (!session) return;
    setLoading(true);
    getContributionTask(session.id)
      .then((d) => setTask(d.task))
      .catch(() => setTask(null))
      .finally(() => setLoading(false));
  }, [session]);

  const handleGenerate = async () => {
    if (!session) return;
    setError(null);
    setGenerating(true);
    try {
      const result = await generateContributionTask(session.id);
      setTask(result.task);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate task");
    } finally {
      setGenerating(false);
    }
  };

  const handleSecurityCheck = async () => {
    if (!session) return;
    setError(null);
    setChecking(true);
    try {
      const result = await runPreContributionCheck(session.id);
      setPreCheck(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Security check failed");
    } finally {
      setChecking(false);
    }
  };

  if (!session || !analysis) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-gray-50">
        <p className="text-gray-500 mb-3">No active session.</p>
        <button onClick={() => navigate("/")} className="bg-indigo-600 text-white rounded-lg px-4 py-2 text-sm">Go to Home</button>
      </div>
    );
  }

  if (loading) return <div className="flex-1 bg-gray-50"><LoadingSpinner label="Loading contribution task…" /></div>;

  // Parse JSON fields
  const relevantFiles: string[] = task?.relevant_files ? JSON.parse(task.relevant_files) as string[] : [];
  const relatedTests: string[] = task?.related_tests ? JSON.parse(task.related_tests) as string[] : [];

  return (
    <div className="flex-1 overflow-auto bg-gray-50 p-6">
      <div className="max-w-3xl mx-auto">
        <div className="mb-5">
          <h1 className="text-xl font-bold text-gray-900">First Contribution</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            A repository-specific task matched to your demonstrated knowledge level.
          </p>
        </div>

        {error && <div className="mb-4"><ErrorBanner message={error} /></div>}

        {!task ? (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-8 text-center">
            <p className="text-3xl mb-3">⚡</p>
            <p className="text-gray-600 font-medium mb-1">No contribution task yet</p>
            <p className="text-sm text-gray-400 mb-4">
              Complete the Knowledge Check to generate your first contribution task.
            </p>
            <div className="flex gap-3 justify-center">
              <button
                onClick={() => navigate("/knowledge")}
                className="text-sm border border-gray-300 text-gray-600 rounded-lg px-4 py-2 hover:bg-gray-50"
              >
                View Knowledge Map
              </button>
              <button
                onClick={() => void handleGenerate()}
                disabled={generating}
                className="text-sm bg-indigo-600 text-white rounded-lg px-4 py-2 hover:bg-indigo-700 disabled:opacity-50"
              >
                {generating ? "Generating…" : "Generate Task"}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Task header */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`text-xs font-medium rounded-full px-2 py-0.5 border ${
                      task.difficulty === "beginner"
                        ? "bg-green-100 text-green-700 border-green-200"
                        : "bg-amber-100 text-amber-700 border-amber-200"
                    }`}>
                      {task.difficulty}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-gray-900">{task.title}</h2>
                  <p className="mt-1 text-sm text-gray-600">{task.description}</p>
                </div>
              </div>
            </div>

            {/* Relevant files */}
            {relevantFiles.length > 0 && (
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                <h3 className="text-sm font-semibold text-gray-700 mb-2">📁 Relevant Files</h3>
                <div className="flex flex-wrap gap-2">
                  {relevantFiles.map((f) => <FileChip key={f} path={f} />)}
                </div>
              </div>
            )}

            {/* Existing patterns */}
            {task.related_patterns && (
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                <h3 className="text-sm font-semibold text-gray-700 mb-2">🔧 Existing Patterns</h3>
                <p className="text-sm text-gray-600 whitespace-pre-wrap">{task.related_patterns}</p>
              </div>
            )}

            {/* Related tests */}
            {relatedTests.length > 0 && (
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                <h3 className="text-sm font-semibold text-gray-700 mb-2">🧪 Related Tests</h3>
                <div className="flex flex-wrap gap-2">
                  {relatedTests.map((t) => <FileChip key={t} path={t} />)}
                </div>
              </div>
            )}

            {/* Verification + security */}
            <div className="grid sm:grid-cols-2 gap-4">
              {task.verification_steps && (
                <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                  <h3 className="text-sm font-semibold text-gray-700 mb-2">✅ Verification Steps</h3>
                  <p className="text-sm text-gray-600 whitespace-pre-wrap">{task.verification_steps}</p>
                </div>
              )}
              {task.security_considerations && (
                <div className="bg-white rounded-xl border border-amber-200 bg-amber-50 p-4 rounded-xl">
                  <h3 className="text-sm font-semibold text-amber-700 mb-2">🛡️ Security Considerations</h3>
                  <p className="text-sm text-amber-800 whitespace-pre-wrap">{task.security_considerations}</p>
                </div>
              )}
            </div>

            {/* Blast radius */}
            {task.blast_radius_justification && (
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                <h3 className="text-sm font-semibold text-gray-700 mb-2">🎯 Blast Radius Justification</h3>
                <p className="text-sm text-gray-600">{task.blast_radius_justification}</p>
              </div>
            )}

            {/* Pre-contribution security check */}
            {analysis.isDemo && (
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-gray-700">🔍 Pre-Contribution Security Check</h3>
                  {!preCheck && (
                    <button
                      onClick={() => void handleSecurityCheck()}
                      disabled={checking}
                      className="text-xs bg-indigo-50 text-indigo-600 border border-indigo-200 rounded px-2 py-1 hover:bg-indigo-100 disabled:opacity-50"
                    >
                      {checking ? "Running…" : "Run Check"}
                    </button>
                  )}
                </div>
                {preCheck ? (
                  <div className="space-y-2">
                    <p className="text-xs text-gray-500 italic">{preCheck.scope_disclaimer}</p>
                    <p className="text-sm text-gray-700">{preCheck.summary}</p>
                    {preCheck.findings.length > 0 && (
                      <div className="space-y-2">
                        {preCheck.findings.map((f, i) => (
                          <SecurityFindingCard key={i} finding={f} />
                        ))}
                      </div>
                    )}
                    <p className="text-xs text-gray-500">
                      Tests identified: {preCheck.tests_identified ? "✓ Yes" : "✗ No"}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-gray-400">
                    Run the check to evaluate the contribution area for security concerns.
                  </p>
                )}
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={() => void handleGenerate()}
                disabled={generating}
                className="text-sm border border-gray-300 text-gray-600 rounded-lg px-4 py-2 hover:bg-gray-50 disabled:opacity-50"
              >
                {generating ? "Regenerating…" : "Regenerate Task"}
              </button>
              <button
                onClick={() => navigate("/readiness")}
                className="text-sm bg-indigo-600 text-white rounded-lg px-4 py-2 hover:bg-indigo-700"
              >
                View Readiness Report →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
