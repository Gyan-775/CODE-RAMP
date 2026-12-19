/**
 * server/services/knowledgeService.ts
 *
 * Tracks per-concept understanding for an onboarding session.
 * Implements the adaptive learning state machine from the plan.
 *
 * Required concepts (must all score >= 70 for CONTRIBUTION_READY):
 *   repository_structure, architecture, routing, authentication,
 *   business_logic, testing, security
 *
 * All ten tracked concepts:
 *   repository_structure, architecture, routing, authentication,
 *   business_logic, database, testing, configuration, deployment, security
 */

import {
  getDb,
  upsertKnowledgeConcept,
  getConceptsForSession,
  insertKnowledgeGap,
  resolveKnowledgeGap,
  getOpenGapsForSession,
  getAllGapsForSession,
  insertAssessmentQuestion,
  insertAssessmentAttempt,
  getAssessmentQuestionForSession,
  type KnowledgeConcept,
  type KnowledgeGap,
  type AssessmentQuestion,
} from "../db/database.js";

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

/** All ten tracked concept keys */
export const ALL_CONCEPT_KEYS = [
  "repository_structure",
  "architecture",
  "routing",
  "authentication",
  "business_logic",
  "database",
  "testing",
  "configuration",
  "deployment",
  "security",
] as const;

export type ConceptKey = (typeof ALL_CONCEPT_KEYS)[number];

export class AssessmentQuestionNotFoundError extends Error {
  readonly statusCode = 404;

  constructor() {
    super("Assessment question not found for this session");
    this.name = "AssessmentQuestionNotFoundError";
  }
}

/** Concepts that must all score >= 70 for CONTRIBUTION_READY */
export const REQUIRED_CONCEPTS: ConceptKey[] = [
  "repository_structure",
  "architecture",
  "routing",
  "authentication",
  "business_logic",
  "testing",
  "security",
];

/** Minimum score for an individual concept to be "understood" */
export const CONCEPT_THRESHOLD = 70;

/** Points added on correct answer */
export const SCORE_INCREMENT = 20;
/** Points deducted on incorrect answer */
export const SCORE_DECREMENT = 10;

// ─────────────────────────────────────────────────────────────────────────────
// Score / status helpers
// ─────────────────────────────────────────────────────────────────────────────

export type ConceptStatus = KnowledgeConcept["status"];

export function scoreToStatus(score: number | null): ConceptStatus {
  if (score === null) return "unknown";
  if (score >= 80) return "understood";
  if (score >= 50) return "partial";
  return "gap";
}

export function scoreToLabel(score: number | null): { label: string; symbol: string } {
  if (score === null) return { label: "Not yet assessed", symbol: "—" };
  if (score >= 80) return { label: "Understood", symbol: "✓" };
  if (score >= 50) return { label: "Partial", symbol: "△" };
  return { label: "Gap", symbol: "✗" };
}

// ─────────────────────────────────────────────────────────────────────────────
// Concept lifecycle
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Ensure all ten concept rows exist for a session.
 * Idempotent — safe to call multiple times.
 */
export function initConceptsForSession(sessionId: string): void {
  const existing = new Set(
    getConceptsForSession(sessionId).map((c) => c.concept_key),
  );
  for (const key of ALL_CONCEPT_KEYS) {
    if (!existing.has(key)) {
      upsertKnowledgeConcept({
        session_id: sessionId,
        concept_key: key,
        baseline_score: null,
        current_score: null,
        status: "unknown",
        last_assessed_at: null,
      });
    }
  }
}

/**
 * Get the concept row for a specific key, initialising it if missing.
 */
export function getOrInitConcept(sessionId: string, conceptKey: string): KnowledgeConcept {
  const concepts = getConceptsForSession(sessionId);
  const found = concepts.find((c) => c.concept_key === conceptKey);
  if (found) return found;

  upsertKnowledgeConcept({
    session_id: sessionId,
    concept_key: conceptKey,
    baseline_score: null,
    current_score: null,
    status: "unknown",
    last_assessed_at: null,
  });
  return getConceptsForSession(sessionId).find((c) => c.concept_key === conceptKey)!;
}

// ─────────────────────────────────────────────────────────────────────────────
// Assessment question management
// ─────────────────────────────────────────────────────────────────────────────

export function createQuestion(
  sessionId: string,
  conceptKey: string,
  questionText: string,
  correctAnswerHint: string | null,
): number {
  return insertAssessmentQuestion({
    session_id: sessionId,
    concept_key: conceptKey,
    question_text: questionText,
    correct_answer_hint: correctAnswerHint,
    created_at: Date.now(),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Answer processing — the core state machine
// ─────────────────────────────────────────────────────────────────────────────

export interface AnswerResult {
  isCorrect: boolean;
  newScore: number;
  newStatus: ConceptStatus;
  feedback: string;
  misconception: string | null;
  gapId: number | null;
}

/**
 * Process a developer's answer to a question.
 *
 * - Records an attempt row.
 * - On first answer: records baseline_score.
 * - Correct: score += 20 (cap 100), update status.
 * - Incorrect: score -= 10 (floor 0), status = "gap", create gap row.
 */
export function processAnswer(
  sessionId: string,
  questionId: number,
  developerAnswer: string,
  isCorrect: boolean,
  aiFeedback: string,
  misconception: string | null = null,
): AnswerResult {
  const question = getAssessmentQuestionForSession(questionId, sessionId);
  if (!question) throw new AssessmentQuestionNotFoundError();

  const conceptKey = question.concept_key;
  const concept = getOrInitConcept(sessionId, conceptKey);

  const currentScore = concept.current_score ?? 50; // default starting score

  // Record attempt
  insertAssessmentAttempt({
    question_id: questionId,
    session_id: sessionId,
    developer_answer: developerAnswer,
    is_correct: isCorrect ? 1 : 0,
    ai_feedback: aiFeedback,
    attempted_at: Date.now(),
  });

  // Calculate new score
  const newScore = isCorrect
    ? Math.min(100, currentScore + SCORE_INCREMENT)
    : Math.max(0, currentScore - SCORE_DECREMENT);

  const newStatus: ConceptStatus = isCorrect
    ? newScore >= CONCEPT_THRESHOLD ? "understood" : "partial"
    : "gap";

  // Record baseline on first assessment
  const baseline = concept.baseline_score ?? newScore;

  upsertKnowledgeConcept({
    session_id: sessionId,
    concept_key: conceptKey,
    baseline_score: baseline,
    current_score: newScore,
    status: newStatus,
    last_assessed_at: Date.now(),
  });

  let gapId: number | null = null;
  if (!isCorrect) {
    gapId = insertKnowledgeGap({
      session_id: sessionId,
      concept_key: conceptKey,
      misconception: misconception,
      teaching_given: null,
      resolved: 0,
      resolved_at: null,
    });
  }

  return { isCorrect, newScore, newStatus, feedback: aiFeedback, misconception, gapId };
}

/**
 * Record teaching given for a gap, and optionally resolve it if the
 * follow-up score is now at or above the threshold.
 */
export function recordTeachingForGap(
  gapId: number,
  teachingText: string,
  newScore: number,
): void {
  const db = getDb();
  db.prepare(
    "UPDATE knowledge_gaps SET teaching_given = ? WHERE id = ?",
  ).run(teachingText, gapId);

  if (newScore >= CONCEPT_THRESHOLD) {
    resolveKnowledgeGap(gapId);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Gap queries
// ─────────────────────────────────────────────────────────────────────────────

export function getOpenGaps(sessionId: string): KnowledgeGap[] {
  return getOpenGapsForSession(sessionId);
}

export function getAllGaps(sessionId: string): KnowledgeGap[] {
  return getAllGapsForSession(sessionId);
}

/**
 * Check whether there are any unresolved gaps on a required concept.
 */
export function hasUnresolvedCriticalGap(sessionId: string): boolean {
  const openGaps = getOpenGapsForSession(sessionId);
  return openGaps.some((g) =>
    (REQUIRED_CONCEPTS as string[]).includes(g.concept_key),
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Concept queries
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Return concepts sorted weakest first (lowest current_score first).
 * Unassessed concepts (null score) are treated as score 0 for ordering.
 */
export function getWeakestConcepts(sessionId: string): KnowledgeConcept[] {
  const concepts = getConceptsForSession(sessionId);
  return [...concepts].sort(
    (a, b) => (a.current_score ?? 0) - (b.current_score ?? 0),
  );
}

/**
 * Return the single weakest concept that still has unresolved gaps
 * OR has a score below the threshold.
 */
export function getNextConceptToCheck(sessionId: string): KnowledgeConcept | null {
  const weakest = getWeakestConcepts(sessionId);
  const openGapKeys = new Set(
    getOpenGapsForSession(sessionId).map((g) => g.concept_key),
  );

  // Prioritise concepts with open gaps first
  const withGap = weakest.find((c) => openGapKeys.has(c.concept_key));
  if (withGap) return withGap;

  // Then lowest-scoring under threshold
  return weakest.find((c) => (c.current_score ?? 0) < CONCEPT_THRESHOLD) ?? null;
}

/**
 * Compute the overall average score across all assessed concepts.
 * Returns 0 if no concepts have been assessed yet.
 */
export function computeOverallScore(sessionId: string): number {
  const concepts = getConceptsForSession(sessionId);
  const assessed = concepts.filter((c) => c.current_score !== null);
  if (assessed.length === 0) return 0;
  const total = assessed.reduce((sum, c) => sum + (c.current_score ?? 0), 0);
  return Math.round(total / assessed.length);
}
