// client/src/pages/HomePage.tsx
// Screen 1: Repository Input

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { analyzeRepo, analyzeDemo } from "../api/client.js";
import { useSessionContext } from "../context/SessionContext.js";
import { LoadingSpinner } from "../components/LoadingSpinner.js";
import { ErrorBanner } from "../components/ErrorBanner.js";

function isValidGitHubUrl(url: string): boolean {
  return /^https:\/\/github\.com\/[^/]+\/[^/]+/.test(url.trim());
}

export function HomePage() {
  const navigate = useNavigate();
  const { setAnalysis, setSession, clearSession } = useSessionContext();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAnalyze(useDemo = false) {
    setError(null);
    if (!useDemo && !isValidGitHubUrl(url)) {
      setError("Please enter a valid public GitHub URL (e.g. https://github.com/owner/repo)");
      return;
    }
    setLoading(true);
    clearSession();
    try {
      const result = useDemo ? await analyzeDemo() : await analyzeRepo(url.trim());
      setAnalysis(result);
      // Build a synthetic session object from the analyze response
      setSession({
        id: result.sessionId,
        repository_id: result.repoId,
        created_at: Math.floor(Date.now() / 1000),
        updated_at: Math.floor(Date.now() / 1000),
        mentor_state: "LEARN",
        overall_status: "LEARNING",
      });
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-gray-50">
        <LoadingSpinner label="Analyzing repository — this may take a moment…" />
        <p className="mt-2 text-xs text-gray-400 max-w-sm text-center">
          Fetching repository data, classifying files, running security preflight, and generating AI insights.
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-xl">
        {/* Hero */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 bg-indigo-50 text-indigo-600 text-xs font-medium rounded-full px-4 py-1.5 mb-4 border border-indigo-200">
            <span>🚀</span> IBM Bob 2.0 Hackathon
          </div>
          <h1 className="text-4xl font-bold text-gray-900 mb-3">CodeRamp</h1>
          <p className="text-lg text-gray-600 max-w-md mx-auto">
            Learn the codebase. Prove you understand it. Ship safely.
          </p>
          <p className="mt-3 text-sm text-gray-500 max-w-md mx-auto">
            Paste a public GitHub repository URL below. CodeRamp will analyze the codebase,
            assess your understanding, and guide you toward a safe first contribution.
          </p>
        </div>

        {/* Input card */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            Public GitHub Repository URL
          </label>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void handleAnalyze(); }}
            placeholder="https://github.com/owner/repository"
            className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 placeholder:text-gray-400"
            data-testid="repo-url-input"
            disabled={loading}
          />

          {error && (
            <div className="mt-2">
              <ErrorBanner message={error} />
            </div>
          )}

          <button
            onClick={() => void handleAnalyze(false)}
            disabled={loading || !url.trim()}
            className="mt-3 w-full bg-indigo-600 text-white rounded-lg py-2.5 text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            data-testid="analyze-button"
          >
            Analyze Repository
          </button>

          <div className="mt-3 flex items-center gap-3">
            <div className="flex-1 h-px bg-gray-200" />
            <span className="text-xs text-gray-400">or</span>
            <div className="flex-1 h-px bg-gray-200" />
          </div>

          <button
            onClick={() => void handleAnalyze(true)}
            disabled={loading}
            className="mt-3 w-full bg-gray-100 text-gray-700 rounded-lg py-2.5 text-sm font-medium hover:bg-gray-200 disabled:opacity-50 transition-colors border border-gray-200"
            data-testid="demo-button"
          >
            Use Demo Repository
          </button>

          <p className="mt-3 text-center text-xs text-gray-400">
            Demo uses the bundled <em>coderamp-demo-app</em> fixture — no GitHub token required.
          </p>
        </div>

        {/* Feature summary */}
        <div className="mt-6 grid grid-cols-3 gap-3 text-center">
          {[
            { icon: "🧠", label: "Adaptive Learning", desc: "Detects gaps, teaches with evidence" },
            { icon: "🛡️", label: "Safety Guard", desc: "Vibe-Coder Security Preflight" },
            { icon: "⚡", label: "First Contribution", desc: "Repository-specific task" },
          ].map((f) => (
            <div key={f.label} className="rounded-xl bg-white border border-gray-200 p-3 shadow-sm">
              <p className="text-2xl mb-1">{f.icon}</p>
              <p className="text-xs font-semibold text-gray-800">{f.label}</p>
              <p className="text-xs text-gray-500 mt-0.5">{f.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
