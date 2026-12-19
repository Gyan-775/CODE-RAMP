/**
 * POST /api/learning/:sessionId/check    — generate a knowledge-check question
 * POST /api/learning/:sessionId/answer   — submit an answer
 * GET  /api/learning/:sessionId/gaps     — retrieve knowledge-gap map
 * GET  /api/learning/:sessionId/progress — retrieve all concept scores
 *
 * DEMO MODE (USE_DEMO=true or repo is_demo):
 *   Uses deterministic question/answer flow via demoMentorService.
 *   No external AI calls.
 */

import { Router } from "express";
import {
  getSession,
  getRepository,
  insertMentorMessage,
} from "../db/database.js";
import {
  generateCheckQuestion,
  evaluateAnswer,
} from "../services/mentorService.js";
import {
  getDemoCheckQuestion,
} from "../services/demoMentorService.js";
import {
  getAllGaps,
  getOpenGaps,
  getWeakestConcepts,
  computeOverallScore,
  initConceptsForSession,
  getNextConceptToCheck,
  createQuestion,
  processAnswer,
} from "../services/knowledgeService.js";
import { getConceptsForSession } from "../db/database.js";
import { asyncRoute } from "../middleware/errorHandler.js";
import type { RepoDigest } from "../../shared/src/types.js";
import { validateText } from "../middleware/security.js";

const router = Router({ mergeParams: true });

function isDemoRepo(repo: { is_demo: number } | null | undefined): boolean {
  return process.env["USE_DEMO"] === "true" || repo?.is_demo === 1;
}

// ── POST /api/learning/:sessionId/check ──────────────────────────────────────
router.post(
  "/:sessionId/check",
  asyncRoute(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string };

    const session = getSession(sessionId);
    if (!session) {
      res.status(404).json({ data: null, error: "Session not found" });
      return;
    }

    const repo = getRepository(session.repository_id);
    if (!repo || !repo.digest) {
      res.status(404).json({ data: null, error: "Repository not found" });
      return;
    }

    // ── DEMO MODE ─────────────────────────────────────────────────────────────
    if (isDemoRepo(repo)) {
      initConceptsForSession(sessionId);
      const nextConcept = getNextConceptToCheck(sessionId);
      if (!nextConcept) {
        res.json({
          data: {
            role: "assistant",
            content: "Great work! You've demonstrated understanding of all required concepts. Ready to move to your first contribution?",
            question_id: -1,
            concept_key: "",
            mentor_state: "CHECK",
          },
          error: null,
        });
        return;
      }
      const demoQ = getDemoCheckQuestion(nextConcept.concept_key);
      const questionId = createQuestion(sessionId, demoQ.concept_key, demoQ.question, demoQ.correct_answer_hint);
      insertMentorMessage({
        session_id: sessionId,
        role: "assistant",
        content: demoQ.question,
        mentor_state: "CHECK",
        evidence: null,
        diagram: null,
        created_at: Date.now(),
      });
      res.json({
        data: {
          role: "assistant",
          content: demoQ.question,
          question_id: questionId,
          concept_key: demoQ.concept_key,
          mentor_state: "CHECK",
        },
        error: null,
      });
      return;
    }

    // ── LIVE MODE ─────────────────────────────────────────────────────────────
    const digest = JSON.parse(repo.digest) as RepoDigest;
    const reply = await generateCheckQuestion(sessionId, digest.text);
    res.json({ data: reply, error: null });
  })
);

// ── POST /api/learning/:sessionId/answer ─────────────────────────────────────
router.post(
  "/:sessionId/answer",
  asyncRoute(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string };
    const { questionId, answer } = req.body as {
      questionId?: number;
      answer?: string;
    };

    if (!Number.isInteger(questionId) || !questionId || !validateText(answer, 4000)) {
      res
        .status(400)
        .json({ data: null, error: "questionId must be a positive integer and answer is required (maximum 4000 characters)" });
      return;
    }

    const session = getSession(sessionId);
    if (!session) {
      res.status(404).json({ data: null, error: "Session not found" });
      return;
    }

    const repo = getRepository(session.repository_id);
    if (!repo || !repo.digest) {
      res.status(404).json({ data: null, error: "Repository not found" });
      return;
    }

    // ── DEMO MODE ─────────────────────────────────────────────────────────────
    if (isDemoRepo(repo)) {
      // Accept any answer as partially correct in demo — rewards participation
      const isCorrect = answer.trim().length >= 10;
      const feedback = isCorrect
        ? "Good answer! You've identified the key aspects of this concept in the demo repository."
        : "Keep exploring! Try to reference specific files or patterns from the repository.";

      const result = processAnswer(sessionId, questionId, answer, isCorrect, feedback, null);

      insertMentorMessage({
        session_id: sessionId,
        role: "user",
        content: answer,
        mentor_state: "CHECK",
        evidence: null,
        diagram: null,
        created_at: Date.now(),
      });
      insertMentorMessage({
        session_id: sessionId,
        role: "assistant",
        content: feedback,
        mentor_state: "CHECK",
        evidence: null,
        diagram: null,
        created_at: Date.now() + 1,
      });

      // Fetch the concept_key from the question row
      const { getAssessmentQuestion } = await import("../db/database.js");
      const qRow = getAssessmentQuestion(questionId);

      res.json({
        data: {
          role: "assistant",
          content: feedback,
          is_correct: isCorrect,
          new_score: result.newScore,
          concept_key: qRow?.concept_key ?? "general",
          gap_id: result.gapId,
          mentor_state: "CHECK",
        },
        error: null,
      });
      return;
    }

    // ── LIVE MODE ─────────────────────────────────────────────────────────────
    const digest = JSON.parse(repo.digest) as RepoDigest;
    const evalReply = await evaluateAnswer(
      sessionId,
      questionId,
      answer,
      digest.text,
    );
    res.json({ data: evalReply, error: null });
  })
);

// ── GET /api/learning/:sessionId/gaps ────────────────────────────────────────
router.get(
  "/:sessionId/gaps",
  asyncRoute(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string };
    if (!getSession(sessionId)) {
      res.status(404).json({ data: null, error: "Session not found" });
      return;
    }
    const openGaps = getOpenGaps(sessionId);
    const allGaps = getAllGaps(sessionId);
    res.json({ data: { openGaps, allGaps }, error: null });
  })
);

// ── GET /api/learning/:sessionId/progress ────────────────────────────────────
router.get(
  "/:sessionId/progress",
  asyncRoute(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string };
    if (!getSession(sessionId)) {
      res.status(404).json({ data: null, error: "Session not found" });
      return;
    }
    const concepts = getConceptsForSession(sessionId);
    const overallScore = computeOverallScore(sessionId);
    const weakest = getWeakestConcepts(sessionId);
    res.json({ data: { concepts, overallScore, weakest }, error: null });
  })
);

export default router;
