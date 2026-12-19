// client/src/components/KnowledgeConceptCard.tsx
// Renders a single knowledge concept card with score, status, and action.

import type { KnowledgeConcept } from "../types/index.js";

interface Props {
  concept: KnowledgeConcept;
  onPractice?: (conceptKey: string) => void;
  showBaseline?: boolean;
}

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

const REQUIRED = new Set([
  "repository_structure",
  "architecture",
  "routing",
  "authentication",
  "business_logic",
  "testing",
  "security",
]);

function scoreColor(score: number | null): string {
  if (score === null) return "text-gray-400";
  if (score >= 80) return "text-emerald-600";
  if (score >= 50) return "text-amber-600";
  return "text-red-500";
}

function scoreLabel(score: number | null): string {
  if (score === null) return "Not assessed";
  if (score >= 80) return "Understood";
  if (score >= 50) return "Partial";
  return "Gap";
}

function scoreSymbol(score: number | null): string {
  if (score === null) return "—";
  if (score >= 80) return "✓";
  if (score >= 50) return "△";
  return "✗";
}

function statusBg(score: number | null): string {
  if (score === null) return "bg-gray-50 border-gray-200";
  if (score >= 80) return "bg-emerald-50 border-emerald-200";
  if (score >= 50) return "bg-amber-50 border-amber-200";
  return "bg-red-50 border-red-200";
}

export function KnowledgeConceptCard({ concept, onPractice, showBaseline = false }: Props) {
  const label = CONCEPT_LABELS[concept.concept_key] ?? concept.concept_key;
  const isRequired = REQUIRED.has(concept.concept_key);
  const score = concept.current_score;
  const baseline = concept.baseline_score;

  return (
    <div
      className={`rounded-xl border p-4 transition-colors hover:border-indigo-200 ${statusBg(score)}`}
      data-testid={`concept-card-${concept.concept_key}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className={`text-sm font-mono font-bold ${scoreColor(score)}`}>
              {scoreSymbol(score)}
            </span>
            <span className="font-medium text-gray-800 text-sm truncate">{label}</span>
            {isRequired && (
              <span className="text-[10px] uppercase tracking-wide bg-indigo-100 text-indigo-700 rounded px-1.5 py-0.5 shrink-0">
                required
              </span>
            )}
          </div>
          <p className={`mt-0.5 text-xs ${scoreColor(score)}`}>{scoreLabel(score)}</p>

          {/* Progress bar */}
          <div className="mt-2 h-1.5 rounded-full bg-gray-200 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                score === null
                  ? "w-0"
                  : score >= 80
                  ? "bg-emerald-500"
                  : score >= 50
                  ? "bg-amber-400"
                  : "bg-red-400"
              }`}
              style={{ width: score === null ? "0%" : `${score}%` }}
            />
          </div>

          {/* Score numbers */}
          <div className="mt-1 flex items-center gap-2 text-xs text-gray-500">
            <span>Score: <strong>{score ?? "—"}</strong></span>
            {showBaseline && baseline !== null && (
              <span className="text-gray-400">Baseline: {baseline}</span>
            )}
          </div>
        </div>

        {/* Practice button */}
        {onPractice && (score === null || score < 70) && (
          <button
            onClick={() => onPractice(concept.concept_key)}
            className="shrink-0 text-xs bg-white border border-indigo-300 text-indigo-600 rounded-lg px-2 py-1 hover:bg-indigo-50 transition-colors"
          >
            Practice
          </button>
        )}
      </div>
    </div>
  );
}
