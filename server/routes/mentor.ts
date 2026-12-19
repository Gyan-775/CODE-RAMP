/**
 * POST /api/mentor/:sessionId/message  — send a message; get mentor reply
 * GET  /api/mentor/:sessionId/history  — retrieve message history
 *
 * DEMO MODE (USE_DEMO=true or session is_demo):
 *   Routes to demoMentorService — zero external calls, deterministic responses.
 *
 * LIVE MODE (USE_DEMO=false):
 *   Routes to mentorService which uses the configured AI provider (Gemini).
 */

import { Router } from "express";
import {
  getSession,
  getRepository,
  getMessagesForSession,
  insertMentorMessage,
  clearMessagesForSession,
  updateSessionState,
} from "../db/database.js";
import {
  handleLearnMessage,
  evaluateAnswer,
  getMentorState,
  LEARN_EXCHANGE_LIMIT,
} from "../services/mentorService.js";
import {
  handleDemoLearnMessage,
} from "../services/demoMentorService.js";
import { asyncRoute } from "../middleware/errorHandler.js";
import type { RepoDigest } from "../../shared/src/types.js";
import { validateText } from "../middleware/security.js";

const router = Router({ mergeParams: true });

// ─────────────────────────────────────────────────────────────────────────────
// Helper: detect demo mode for this request
// ─────────────────────────────────────────────────────────────────────────────

function isDemoSession(repo: { is_demo: number } | null | undefined): boolean {
  // Global demo mode OR the session's repository was loaded as demo
  return process.env["USE_DEMO"] === "true" || repo?.is_demo === 1;
}

// ── POST /api/mentor/:sessionId/message ───────────────────────────────────────
router.post(
  "/:sessionId/message",
  asyncRoute(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string };
    const { message } = req.body as { message?: string };

    if (!validateText(message, 4000)) {
      res.status(400).json({ data: null, error: "message is required and must be at most 4000 characters" });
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

    const digest = JSON.parse(repo.digest) as RepoDigest;
    const currentState = getMentorState(sessionId) ?? "LEARN";

    // ── DEMO MODE: deterministic responses, no external calls ─────────────────
    if (isDemoSession(repo)) {
      if (currentState === "CHECK") {
        const { questionId } = req.body as { questionId?: number };
        if (!questionId) {
          // No active question — recover to LEARN safely
          updateSessionState(sessionId, "LEARN", session.overall_status);
          const learnMessages = getMessagesForSession(sessionId).filter(
            (m) => m.mentor_state === "LEARN" && m.role === "user",
          );
          const reply = handleDemoLearnMessage(message, learnMessages.length);
          // Persist messages
          insertMentorMessage({ session_id: sessionId, role: "user", content: message, mentor_state: "LEARN", evidence: null, diagram: null, created_at: Date.now() });
          insertMentorMessage({ session_id: sessionId, role: "assistant", content: reply.content, mentor_state: "LEARN", evidence: JSON.stringify(reply.evidence), diagram: reply.diagram, created_at: Date.now() + 1 });
          res.json({ data: reply, error: null });
          return;
        }
        // Demo CHECK: treat the answer as correct, give feedback, persist
        const feedback = `Good answer! In the demo repository, ${message.trim().length > 0 ? "your response covers the key concept." : "please provide more detail."}`;
        insertMentorMessage({ session_id: sessionId, role: "user", content: message, mentor_state: "CHECK", evidence: null, diagram: null, created_at: Date.now() });
        insertMentorMessage({ session_id: sessionId, role: "assistant", content: feedback, mentor_state: "CHECK", evidence: null, diagram: null, created_at: Date.now() + 1 });
        res.json({
          data: {
            role: "assistant",
            content: feedback,
            is_correct: true,
            new_score: 75,
            concept_key: "general",
            gap_id: null,
            mentor_state: "CHECK",
          },
          error: null,
        });
        return;
      }

      // LEARN or CONTRIBUTE in demo mode
      const learnMessages = getMessagesForSession(sessionId).filter(
        (m) => m.mentor_state === "LEARN" && m.role === "user",
      );
      const reply = handleDemoLearnMessage(message, learnMessages.length + 1);
      insertMentorMessage({ session_id: sessionId, role: "user", content: message, mentor_state: currentState, evidence: null, diagram: null, created_at: Date.now() });
      insertMentorMessage({ session_id: sessionId, role: "assistant", content: reply.content, mentor_state: currentState, evidence: JSON.stringify(reply.evidence), diagram: reply.diagram, created_at: Date.now() + 1 });

      const outReply = { ...reply, mentor_state: currentState as "LEARN" | "CHECK" | "CONTRIBUTE" };
      if (learnMessages.length + 1 >= LEARN_EXCHANGE_LIMIT) {
        (outReply as typeof reply).suggested_transition = "CHECK";
      }
      res.json({ data: outReply, error: null });
      return;
    }

    // ── LIVE MODE: real AI via provider ───────────────────────────────────────
    if (currentState === "LEARN") {
      const reply = await handleLearnMessage(sessionId, message, digest.text);
      res.json({ data: reply, error: null });
    } else if (currentState === "CHECK") {
      const { questionId } = req.body as { questionId?: number };
      if (!questionId) {
        // No active questionId — recover safely to LEARN
        updateSessionState(sessionId, "LEARN", session.overall_status);
        const reply = await handleLearnMessage(sessionId, message, digest.text);
        res.json({ data: reply, error: null });
        return;
      }
      const evalReply = await evaluateAnswer(
        sessionId,
        questionId,
        message,
        digest.text,
      );
      res.json({ data: evalReply, error: null });
    } else {
      // CONTRIBUTE — free-form learn is still allowed
      const reply = await handleLearnMessage(sessionId, message, digest.text);
      res.json({ data: reply, error: null });
    }
  })
);

// ── GET /api/mentor/:sessionId/history ────────────────────────────────────────
router.get(
  "/:sessionId/history",
  asyncRoute(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string };
    if (!getSession(sessionId)) {
      res.status(404).json({ data: null, error: "Session not found" });
      return;
    }
    const messages = getMessagesForSession(sessionId);
    res.json({ data: { messages }, error: null });
  })
);

// ── DELETE /api/mentor/:sessionId/history ────────────────────────────────────
router.delete(
  "/:sessionId/history",
  asyncRoute(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string };
    if (!getSession(sessionId)) {
      res.status(404).json({ data: null, error: "Session not found" });
      return;
    }
    const cleared = clearMessagesForSession(sessionId);
    updateSessionState(sessionId, "LEARN", getSession(sessionId)!.overall_status);
    res.json({ data: { cleared }, error: null });
  }),
);

export default router;
