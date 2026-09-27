// client/src/pages/SecurityPage.tsx
// Screen 5: Security Preflight Findings

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useSessionContext } from "../context/SessionContext.js";
import { getSecurityFindings } from "../api/client.js";
import { SecurityFindingCard } from "../components/SecurityFindingCard.js";
import { LoadingSpinner } from "../components/LoadingSpinner.js";
import { ErrorBanner } from "../components/ErrorBanner.js";
import type { SecurityFinding } from "../types/index.js";

const SEVERITY_ORDER = ["high", "medium", "low", "info"] as const;

export function SecurityPage() {
  const navigate = useNavigate();
  const { analysis } = useSessionContext();
  const [findings, setFindings] = useState<SecurityFinding[]>([]);
  const [disclaimer, setDisclaimer] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!analysis) return;
    setLoading(true);
    getSecurityFindings(analysis.repoId)
      .then((d) => {
        setFindings(d.findings);
        setDisclaimer(d.disclaimer);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load findings"))
      .finally(() => setLoading(false));
  }, [analysis]);

  if (!analysis) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-gray-50">
        <p className="text-gray-500 mb-3">No active session.</p>
        <button onClick={() => navigate("/")} className="bg-indigo-600 text-white rounded-lg px-4 py-2 text-sm">Go to Home</button>
      </div>
    );
  }

  if (loading) return <div className="flex-1 bg-gray-50"><LoadingSpinner label="Loading security findings…" /></div>;

  return (
    <div className="flex-1 overflow-auto bg-gray-50 p-6">
      <div className="max-w-3xl mx-auto">
        {/* Header */}
        <div className="mb-5">
          <h1 className="text-xl font-bold text-gray-900">Security Preflight</h1>
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-2">
            ⚠️ {disclaimer || "Potential risks detected by automated checks. Not a security audit."}
          </p>
        </div>

        {error && <ErrorBanner message={error} />}

        {/* Summary */}
        {findings.length > 0 && (
          <div className="flex gap-3 mb-5">
            {SEVERITY_ORDER.map((sev) => {
              const count = findings.filter((f) => f.severity === sev).length;
              if (count === 0) return null;
              return (
                <div key={sev} className="bg-white border border-gray-200 rounded-xl px-4 py-2 text-center shadow-sm">
                  <p className={`text-xl font-bold ${
                    sev === "high" ? "text-red-500" :
                    sev === "medium" ? "text-amber-500" :
                    sev === "low" ? "text-yellow-500" : "text-blue-500"
                  }`}>{count}</p>
                  <p className="text-xs text-gray-500 capitalize">{sev}</p>
                </div>
              );
            })}
          </div>
        )}

        {/* Grouped findings */}
        {findings.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-3xl mb-3">✅</p>
            <p className="text-gray-600 font-medium">No security findings detected</p>
            <p className="text-sm text-gray-400 mt-1">Automated checks found no obvious issues.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {SEVERITY_ORDER.map((sev) => {
              const group = findings.filter((f) => f.severity === sev);
              if (group.length === 0) return null;
              return (
                <div key={sev}>
                  <h2 className="text-sm font-semibold text-gray-600 uppercase tracking-wide mb-2">
                    {sev} ({group.length})
                  </h2>
                  <div className="space-y-3">
                    {group.map((f, i) => (
                      <SecurityFindingCard key={`${f.file_path}-${i}`} finding={f} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
