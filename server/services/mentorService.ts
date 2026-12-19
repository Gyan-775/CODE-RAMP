/**
 * server/services/mentorService.ts
 *
 * Orchestrates the AI Codebase Mentor state machine.
 *
 * States:
 *   LEARN      — free-form Q&A grounded in the repository
 *   CHECK      — knowledge-check questions, weakest concept first
 *   CONTRIBUTE — readiness verified, contribution task generated
 *
 * Transitions:
 *   LEARN → CHECK: when developer signals readiness OR after LEARN_EXCHANGE_LIMIT exchanges
 *   CHECK → LEARN: at any time (developer asks a question)
 *   CHECK → CONTRIBUTE: when evaluateReadiness() → CONTRIBUTION_READY
 */

import {
  getSession,
  updateSessionState,
  insertMentorMessage,
  getMessagesForSession,
  type MentorMessage,
} from "../db/database.js";
import {
  chat,
  type ChatMessage,
} from "./aiProvider.js";
import { WatsonxError } from "./watsonxService.js";
import {
  buildMentorReplyPrompt,
  buildKnowledgeQuestionPrompt,
  buildAnswerEvaluationPrompt,
  TOKEN_BUDGETS,
} from "./promptLibrary.js";
import {
  initConceptsForSession,
  getNextConceptToCheck,
  processAnswer,
  recordTeachingForGap,
  createQuestion,
  computeOverallScore,
  AssessmentQuestionNotFoundError,
} from "./knowledgeService.js";
import { evaluateReadiness } from "./readinessService.js";

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

/** Number of LEARN exchanges before suggesting CHECK mode */
export const LEARN_EXCHANGE_LIMIT = 5;

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export type MentorState = "LEARN" | "CHECK" | "CONTRIBUTE";

export interface MentorReply {
  role: "assistant";
  content: string;
  evidence: Array<{ file: string; symbol: string | null; reason: string }>;
  diagram: string | null;
  mentor_state: MentorState;
  /** Set if the mentor is suggesting a state transition */
  suggested_transition?: MentorState;
}

export interface CheckReply {
  role: "assistant";
  content: string;
  question_id: number;
  concept_key: string;
  mentor_state: "CHECK";
}

export interface EvaluationReply {
  role: "assistant";
  content: string;
  is_correct: boolean;
  new_score: number;
  concept_key: string;
  gap_id: number | null;
  mentor_state: "CHECK";
}

function parseEmbeddedMentorResponse(answer: unknown): {
  content: string;
  evidence?: Array<{ file: string; symbol?: string | null; reason: string }>;
  diagram?: string | null;
} | null {
  if (typeof answer !== "string") {
    return null;
  }

  const trimmed = answer.trim();
  if (!trimmed || (!trimmed.startsWith("{") && !trimmed.startsWith("```"))) return null;

  try {
    const source = trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    const nested = JSON.parse(source) as {
      answer?: unknown;
      evidence?: Array<{ file: string; symbol?: string | null; reason: string }>;
      sources?: Array<{ file: string; symbol?: string | null; reason: string }>;
      diagram?: string | null;
    };
    if (nested && typeof nested.answer === "string" && nested.answer.trim()) {
      return {
        content: nested.answer.trim(),
        ...((nested.sources ?? nested.evidence) ? { evidence: nested.sources ?? nested.evidence } : {}),
        ...(nested.diagram !== undefined ? { diagram: nested.diagram } : {}),
      };
    }
  } catch {
    return null;
  }
  return null;
}

function normalizeMentorAnswer(answer: unknown): string {
  if (typeof answer !== "string") {
    return "I could not determine an answer from the repository context.";
  }
  const source = parseEmbeddedMentorResponse(answer)?.content ?? answer;
  return cleanMentorText(source);
}

export function cleanMentorText(text: string): string {
  let cleaned = text
    .replace(/\\r\\n|\\n/g, "\n")
    .replace(/\\r/g, "\n")
    .replace(/\\t/g, " ")
    .replace(/\\"/g, "\"")
    .replace(/\\\\/g, "\\");

  const leakedMetadata = cleaned.search(/\n?\s*["']?(?:evidence|diagram)["']?\s*:/i);
  if (leakedMetadata >= 0) cleaned = cleaned.slice(0, leakedMetadata);

  cleaned = cleaned
    .replace(/^\s*```(?:markdown|text)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .replace(/^\s*\|?\s*:?-{3,}(?:\s*\|\s*:?-{3,})+\s*\|?\s*\n?/i, "")
    .replace(/^\s*[{[]\s*/, "")
    .replace(/\s*[,}]\s*$/, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return cleaned || "I could not determine an answer from the repository context.";
}

// ─────────────────────────────────────────────────────────────────────────────
// LEARN state
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Handle a free-form developer question in LEARN state.
 * Returns a repository-grounded answer with optional evidence and diagram.
 */
export async function handleLearnMessage(
  sessionId: string,
  userMessage: string,
  repoDigest: string,
): Promise<MentorReply> {
  // Keep the prompt bounded; the repository digest already supplies grounding.
  const history = getMessagesForSession(sessionId)
    .slice(-4)
    .map((m): ChatMessage => ({
      role: m.role,
      content: m.content,
    }));

  const compactDigest = repoDigest.length > 24_000
    ? `${repoDigest.slice(0, 24_000)}\n[Repository context truncated to control request size.]`
    : repoDigest;
  const messages: ChatMessage[] = buildMentorReplyPrompt(
    compactDigest,
    userMessage,
    history,
  );

  const raw = await chat<{
    answer?: string;
    evidence?: Array<{ file: string; symbol?: string | null; reason: string }>;
    sources?: Array<{ file: string; symbol?: string | null; reason: string }>;
    diagram?: string | null;
  }>(messages, { maxNewTokens: TOKEN_BUDGETS.mentorReply });

  const embedded = parseEmbeddedMentorResponse(raw.answer);
  const content = embedded?.content ?? normalizeMentorAnswer(raw.answer);
  const evidence = (raw.sources ?? raw.evidence ?? embedded?.evidence ?? []).map((e) => ({
    file: e.file,
    symbol: e.symbol ?? null,
    reason: e.reason,
  }));
  const diagram = raw.diagram ?? embedded?.diagram ?? null;

  // Persist user message
  insertMentorMessage({
    session_id: sessionId,
    role: "user",
    content: userMessage,
    mentor_state: "LEARN",
    evidence: null,
    diagram: null,
    created_at: Date.now(),
  });

  // Persist assistant reply
  insertMentorMessage({
    session_id: sessionId,
    role: "assistant",
    content,
    mentor_state: "LEARN",
    evidence: JSON.stringify(evidence),
    diagram,
    created_at: Date.now() + 1,
  });

  // Count LEARN exchanges to suggest transition
  const learnMessages = getMessagesForSession(sessionId).filter(
    (m) => m.mentor_state === "LEARN" && m.role === "user",
  );
  const suggestedTransition: MentorState | undefined =
    learnMessages.length >= LEARN_EXCHANGE_LIMIT ? "CHECK" : undefined;

  const reply: MentorReply = {
    role: "assistant",
    content,
    evidence,
    diagram,
    mentor_state: "LEARN",
  };
  if (suggestedTransition !== undefined) {
    reply.suggested_transition = suggestedTransition;
  }
  return reply;
}

// ─────────────────────────────────────────────────────────────────────────────
// CHECK state — question generation
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Generate the next knowledge-check question for the weakest concept.
 */
export async function generateCheckQuestion(
  sessionId: string,
  repoDigest: string,
): Promise<CheckReply> {
  // Ensure all concept rows exist
  initConceptsForSession(sessionId);

  const nextConcept = getNextConceptToCheck(sessionId);
  if (!nextConcept) {
    // All concepts above threshold — suggest CONTRIBUTE transition
    return {
      role: "assistant",
      content: "Great work! You have demonstrated understanding of all required concepts. Ready to move to your first contribution?",
      question_id: -1,
      concept_key: "",
      mentor_state: "CHECK",
    };
  }

  const messages: ChatMessage[] = buildKnowledgeQuestionPrompt(
    repoDigest,
    nextConcept.concept_key,
  );

  const raw = await chat<{
    question?: string;
    concept_key?: string;
    correct_answer_hint?: string;
    difficulty?: string;
  }>(messages, { maxNewTokens: TOKEN_BUDGETS.knowledgeQuestion });

  const questionText = raw.question ?? `Describe how "${nextConcept.concept_key}" works in this repository.`;
  const hint = raw.correct_answer_hint ?? null;

  const questionId = createQuestion(
    sessionId,
    nextConcept.concept_key,
    questionText,
    hint,
  );

  // Persist the question as an assistant message
  insertMentorMessage({
    session_id: sessionId,
    role: "assistant",
    content: questionText,
    mentor_state: "CHECK",
    evidence: null,
    diagram: null,
    created_at: Date.now(),
  });

  return {
    role: "assistant",
    content: questionText,
    question_id: questionId,
    concept_key: nextConcept.concept_key,
    mentor_state: "CHECK",
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// CHECK state — answer evaluation
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Evaluate the developer's answer to a check question.
 * Updates scores, creates gap records on incorrect answers.
 */
export async function evaluateAnswer(
  sessionId: string,
  questionId: number,
  developerAnswer: string,
  repoDigest: string,
): Promise<EvaluationReply> {
  const question = getMessagesForSession(sessionId); // used for context only
  void question;

  // Re-fetch the question row
  const { getAssessmentQuestionForSession } = await import("../db/database.js");
  const qRow = getAssessmentQuestionForSession(questionId, sessionId);
  if (!qRow) throw new AssessmentQuestionNotFoundError();

  const messages: ChatMessage[] = buildAnswerEvaluationPrompt(
    repoDigest,
    qRow.question_text,
    qRow.correct_answer_hint ?? "",
    developerAnswer,
  );

  const raw = await chat<{
    is_correct?: boolean;
    score_delta?: number;
    misconception?: string | null;
    feedback?: string;
  }>(messages, { maxNewTokens: TOKEN_BUDGETS.answerEvaluation });

  const isCorrect = raw.is_correct ?? false;
  const feedback = raw.feedback ?? (isCorrect ? "Correct!" : "That's not quite right.");
  const misconception = raw.misconception ?? null;

  // Persist developer's answer
  insertMentorMessage({
    session_id: sessionId,
    role: "user",
    content: developerAnswer,
    mentor_state: "CHECK",
    evidence: null,
    diagram: null,
    created_at: Date.now(),
  });

  const answerResult = processAnswer(
    sessionId,
    questionId,
    developerAnswer,
    isCorrect,
    feedback,
    misconception,
  );

  // If a gap was created, store the feedback as the teaching
  if (answerResult.gapId !== null) {
    recordTeachingForGap(answerResult.gapId, feedback, answerResult.newScore);
  }

  // Persist feedback as assistant message
  insertMentorMessage({
    session_id: sessionId,
    role: "assistant",
    content: feedback,
    mentor_state: "CHECK",
    evidence: null,
    diagram: null,
    created_at: Date.now() + 1,
  });

  return {
    role: "assistant",
    content: feedback,
    is_correct: isCorrect,
    new_score: answerResult.newScore,
    concept_key: qRow.concept_key,
    gap_id: answerResult.gapId,
    mentor_state: "CHECK",
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// State transition helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Transition the mentor to CHECK state.
 */
export function transitionToCheck(sessionId: string): void {
  const session = getSession(sessionId);
  if (!session) throw new Error(`Session ${sessionId} not found`);
  updateSessionState(sessionId, "CHECK", session.overall_status);
}

/**
 * Transition the mentor back to LEARN state.
 */
export function transitionToLearn(sessionId: string): void {
  const session = getSession(sessionId);
  if (!session) throw new Error(`Session ${sessionId} not found`);
  updateSessionState(sessionId, "LEARN", session.overall_status);
}

/**
 * Check if the session is ready to transition to CONTRIBUTE.
 * Returns the readiness result (includes state + reason).
 */
export function checkContributeReadiness(sessionId: string) {
  return evaluateReadiness(sessionId);
}

/**
 * Get the current mentor state for a session.
 */
export function getMentorState(sessionId: string): MentorState | null {
  const session = getSession(sessionId);
  return session?.mentor_state ?? null;
}
