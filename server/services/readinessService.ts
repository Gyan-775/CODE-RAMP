/**
 * server/services/readinessService.ts
 *
 * Evaluates a session's readiness state and assembles the Readiness Report.
 *
 * CONTRIBUTION_READY requires ALL THREE:
 *   1. Every required concept score >= 70
 *   2. Overall average score >= 80
 *   3. No unresolved critical gaps (gaps on required concepts)
 *
 * NEEDS_PRACTICE: overall >= 60 but one or more conditions unmet
 * LEARNING:       overall < 60
 */

import {
  getConceptsForSession,
  getAllGapsForSession,
  upsertReadinessReport,
  getReadinessReport,
  updateSessionState,
  type ReadinessReportRow,
} from "../db/database.js";
import {
  REQUIRED_CONCEPTS,
  CONCEPT_THRESHOLD,
  computeOverallScore,
  hasUnresolvedCriticalGap,
  type ConceptKey,
} from "./knowledgeService.js";

export type ReadinessState = "LEARNING" | "NEEDS_PRACTICE" | "CONTRIBUTION_READY";

export interface ReadinessResult {
  state: ReadinessState;
  overallScore: number;
  conceptScores: Record<string, number | null>;
  requiredConceptsMet: boolean;
  unresolvedCriticalGaps: boolean;
  /** Human-readable explanation of why this state was chosen */
  reason: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Core evaluation
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Evaluate readiness for a session without persisting.
 * Pure function — safe to call as many times as needed.
 */
export function evaluateReadiness(sessionId: string): ReadinessResult {
  const concepts = getConceptsForSession(sessionId);
  const overallScore = computeOverallScore(sessionId);

  const conceptScores: Record<string, number | null> = {};
  for (const c of concepts) {
    conceptScores[c.concept_key] = c.current_score;
  }

  // Check all required concepts >= threshold
  const requiredConceptsMet = REQUIRED_CONCEPTS.every((key) => {
    const score = conceptScores[key] ?? null;
    return score !== null && score >= CONCEPT_THRESHOLD;
  });

  const unresolvedCriticalGaps = hasUnresolvedCriticalGap(sessionId);

  let state: ReadinessState;
  let reason: string;

  if (requiredConceptsMet && overallScore >= 80 && !unresolvedCriticalGaps) {
    state = "CONTRIBUTION_READY";
    reason = "All required concepts are >= 70, overall score is >= 80, and no unresolved critical gaps remain.";
  } else if (overallScore >= 60) {
    state = "NEEDS_PRACTICE";
    const missing: string[] = [];
    if (!requiredConceptsMet) {
      const weakRequired = REQUIRED_CONCEPTS.filter(
        (k) => (conceptScores[k] ?? 0) < CONCEPT_THRESHOLD,
      );
      missing.push(`Required concepts below 70: ${weakRequired.join(", ")}`);
    }
    if (overallScore < 80) missing.push(`Overall score ${overallScore} < 80`);
    if (unresolvedCriticalGaps) missing.push("Unresolved critical gaps remain");
    reason = missing.join(". ");
  } else {
    state = "LEARNING";
    reason = `Overall score ${overallScore} < 60. More learning required.`;
  }

  return { state, overallScore, conceptScores, requiredConceptsMet, unresolvedCriticalGaps, reason };
}

// ─────────────────────────────────────────────────────────────────────────────
// Report assembly and persistence
// ─────────────────────────────────────────────────────────────────────────────

export interface ReadinessReport {
  session_id: string;
  state: ReadinessState;
  overallScore: number;
  conceptScores: Record<string, number | null>;
  gapsResolved: string[];
  gapsRemaining: string[];
  reason: string;
  generatedAt: number;
}

/**
 * Evaluate readiness, persist the report, and update the session's overall_status.
 */
export function generateAndSaveReadinessReport(sessionId: string): ReadinessReport {
  const result = evaluateReadiness(sessionId);

  const allGaps = getAllGapsForSession(sessionId);
  const gapsResolved = [
    ...new Set(allGaps.filter((g) => g.resolved === 1).map((g) => g.concept_key)),
  ];
  const gapsRemaining = [
    ...new Set(allGaps.filter((g) => g.resolved === 0).map((g) => g.concept_key)),
  ];

  const now = Date.now();

  upsertReadinessReport({
    session_id: sessionId,
    knowledge_summary: JSON.stringify(result.conceptScores),
    gaps_resolved: JSON.stringify(gapsResolved),
    gaps_remaining: JSON.stringify(gapsRemaining),
    security_summary: null, // populated later by security service if needed
    final_state: result.state,
    generated_at: now,
  });

  // Sync session's overall_status
  updateSessionState(
    sessionId,
    result.state === "CONTRIBUTION_READY" ? "CONTRIBUTE" : "CHECK",
    result.state,
  );

  return {
    session_id: sessionId,
    state: result.state,
    overallScore: result.overallScore,
    conceptScores: result.conceptScores,
    gapsResolved,
    gapsRemaining,
    reason: result.reason,
    generatedAt: now,
  };
}

/**
 * Retrieve the last persisted readiness report for a session.
 */
export function getReport(sessionId: string): ReadinessReportRow | undefined {
  return getReadinessReport(sessionId);
}
