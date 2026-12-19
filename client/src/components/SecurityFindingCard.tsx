// client/src/components/SecurityFindingCard.tsx
import type { SecurityFinding } from "../types/index.js";

interface Props {
  finding: SecurityFinding;
  onAnswerCheck?: (finding: SecurityFinding, answer: string) => void;
}

const SEVERITY_STYLES: Record<string, { badge: string; border: string; bg: string }> = {
  high: { badge: "bg-red-100 text-red-700", border: "border-red-200", bg: "bg-red-50" },
  medium: { badge: "bg-amber-100 text-amber-700", border: "border-amber-200", bg: "bg-amber-50" },
  low: { badge: "bg-yellow-100 text-yellow-700", border: "border-yellow-200", bg: "bg-yellow-50" },
  info: { badge: "bg-blue-100 text-blue-700", border: "border-blue-200", bg: "bg-blue-50" },
};

export function SecurityFindingCard({ finding, onAnswerCheck }: Props) {
  const styles = SEVERITY_STYLES[finding.severity] ?? SEVERITY_STYLES["info"]!;

  return (
    <div
      className={`rounded-xl border ${styles.border} ${styles.bg} p-5 shadow-sm`}
      data-testid="security-finding"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          {/* Header */}
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className={`text-xs font-semibold uppercase tracking-wide rounded-full px-2 py-0.5 ${styles.badge}`}>
              {finding.severity}
            </span>
            <span className="text-[11px] text-gray-500 bg-gray-100 rounded px-2 py-0.5">
              {finding.finding_type.replace(/_/g, " ")}
            </span>
          </div>

          {/* File */}
          <code className="text-xs font-mono text-gray-700 bg-white border border-gray-200 rounded px-2 py-0.5">
            {finding.file_path}
          </code>

          {/* Description */}
          <p className="mt-2 text-sm text-gray-800">{finding.description}</p>

          {/* Remediation */}
          <div className="mt-2">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-0.5">Remediation</p>
            <p className="text-sm text-gray-700">{finding.remediation}</p>
          </div>

          {/* Knowledge check question */}
          {finding.knowledge_check_question && (
            <div className="mt-3 rounded-lg bg-white border border-gray-200 p-3">
              <p className="text-xs font-medium text-indigo-600 mb-1">💡 Knowledge Check</p>
              <p className="text-sm text-gray-700">{finding.knowledge_check_question}</p>
              {onAnswerCheck && (
                <button
                  onClick={() => {
                    const answer = prompt(finding.knowledge_check_question ?? "");
                    if (answer?.trim()) onAnswerCheck(finding, answer);
                  }}
                  className="mt-2 text-xs bg-indigo-50 text-indigo-600 border border-indigo-200 rounded px-2 py-1 hover:bg-indigo-100 transition-colors"
                >
                  Answer
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
