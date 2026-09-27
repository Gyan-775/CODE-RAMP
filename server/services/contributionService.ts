/**
 * server/services/contributionService.ts
 *
 * Generates a repository-specific first-contribution task for a developer.
 *
 * The task is grounded in real file paths from the repository tree.
 * It is matched to the developer's demonstrated knowledge level (concept scores).
 * Generic tasks ("add a button", "create a page") are never generated.
 */

import {
  insertContributionTask,
  getContributionTaskForSession,
  type ContributionTaskRow,
} from "../db/database.js";
import { chat, type ChatMessage } from "./aiProvider.js";
import {
  buildContributionTaskPrompt,
  TOKEN_BUDGETS,
} from "./promptLibrary.js";
import { getConceptsForSession } from "../db/database.js";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface ContributionTask {
  title: string;
  description: string;
  why_suitable: string;
  expected_difficulty: "beginner" | "intermediate";
  relevant_files: string[];
  existing_patterns: string;
  related_tests: string[];
  verification_steps: string;
  security_considerations: string;
  blast_radius_justification: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Validation helpers
// ─────────────────────────────────────────────────────────────────────────────

const GENERIC_TASK_PHRASES = [
  "add a button",
  "create a new page",
  "add a page",
  "create a button",
  "make a page",
  "build a page",
];

/**
 * Validate that the AI-generated task meets the MVP requirements.
 * Returns an array of validation error strings (empty = valid).
 */
export function validateContributionTask(task: Partial<ContributionTask>): string[] {
  const errors: string[] = [];

  if (!task.title?.trim()) errors.push("title is required");
  if (!task.description?.trim()) errors.push("description is required");
  if (!task.relevant_files?.length) errors.push("relevant_files must not be empty");
  if (!task.blast_radius_justification?.trim()) errors.push("blast_radius_justification is required");
  if (!task.verification_steps?.trim()) errors.push("verification_steps is required");

  // Reject generic tasks
  const titleLower = task.title?.toLowerCase() ?? "";
  const descLower = task.description?.toLowerCase() ?? "";
  for (const phrase of GENERIC_TASK_PHRASES) {
    if (titleLower.includes(phrase) || descLower.includes(phrase)) {
      errors.push(`Task is too generic: "${phrase}" should not appear in a repository-specific task`);
    }
  }

  return errors;
}

// ─────────────────────────────────────────────────────────────────────────────
// Task generation
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Generate a first-contribution task using watsonx.ai.
 *
 * @param sessionId   The onboarding session ID
 * @param repoDigest  The condensed repository digest (from analyzerService)
 */
export async function generateContributionTask(
  sessionId: string,
  repoDigest: string,
): Promise<ContributionTask> {
  // Build concept score map from DB
  const concepts = getConceptsForSession(sessionId);
  const conceptScores: Record<string, number> = {};
  for (const c of concepts) {
    if (c.current_score !== null) {
      conceptScores[c.concept_key] = c.current_score;
    }
  }

  const messages: ChatMessage[] = buildContributionTaskPrompt(repoDigest, conceptScores);

  const raw = await chat<Partial<ContributionTask>>(messages, {
    maxNewTokens: TOKEN_BUDGETS.contributionTask,
  });

  // Validate the generated task
  const errors = validateContributionTask(raw);
  if (errors.length > 0) {
    throw new Error(`Generated contribution task failed validation: ${errors.join("; ")}`);
  }

  const task = raw as ContributionTask;

  // Persist to DB
  insertContributionTask({
    session_id: sessionId,
    title: task.title,
    description: task.description,
    difficulty: task.expected_difficulty ?? "beginner",
    relevant_files: JSON.stringify(task.relevant_files),
    related_patterns: task.existing_patterns,
    related_tests: JSON.stringify(task.related_tests),
    verification_steps: task.verification_steps,
    security_considerations: task.security_considerations,
    blast_radius_justification: task.blast_radius_justification,
    secure_check_result: null,
    created_at: Date.now(),
  });

  return task;
}

/**
 * Retrieve the last generated contribution task for a session.
 * Returns undefined if none has been generated yet.
 */
export function getTask(sessionId: string): ContributionTaskRow | undefined {
  return getContributionTaskForSession(sessionId);
}
