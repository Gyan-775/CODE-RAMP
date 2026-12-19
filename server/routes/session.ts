/**
 * POST /api/session                      — create a new onboarding session
 * GET  /api/session/:sessionId           — get session state
 * PATCH /api/session/:sessionId/state    — update mentor state
 */

import { Router } from "express";
import { randomUUID } from "node:crypto";
import {
  createSession,
  getSession,
  updateSessionState,
  getRepository,
} from "../db/database.js";
import { asyncRoute } from "../middleware/errorHandler.js";
import { initConceptsForSession } from "../services/knowledgeService.js";

const router = Router();

// ── POST /api/session ─────────────────────────────────────────────────────────
router.post(
  "/",
  asyncRoute(async (req, res) => {
    const { repositoryId } = req.body as { repositoryId?: string };
    if (!repositoryId) {
      res.status(400).json({ data: null, error: "repositoryId is required" });
      return;
    }
    const repo = getRepository(repositoryId);
    if (!repo) {
      res.status(404).json({ data: null, error: "Repository not found" });
      return;
    }
    const sessionId = randomUUID();
    const now = Math.floor(Date.now() / 1000);
    createSession({
      id: sessionId,
      repository_id: repositoryId,
      created_at: now,
      updated_at: now,
      mentor_state: "LEARN",
      overall_status: "LEARNING",
    });
    initConceptsForSession(sessionId);
    const session = getSession(sessionId);
    res.status(201).json({ data: session, error: null });
  })
);

// ── GET /api/session/:sessionId ───────────────────────────────────────────────
router.get(
  "/:sessionId",
  asyncRoute(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string };
    const session = getSession(sessionId);
    if (!session) {
      res.status(404).json({ data: null, error: "Session not found" });
      return;
    }
    res.json({ data: session, error: null });
  })
);

// ── PATCH /api/session/:sessionId/state ──────────────────────────────────────
router.patch(
  "/:sessionId/state",
  asyncRoute(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string };
    const { mentorState, overallStatus } = req.body as {
      mentorState?: "LEARN" | "CHECK" | "CONTRIBUTE";
      overallStatus?: "LEARNING" | "NEEDS_PRACTICE" | "CONTRIBUTION_READY";
    };

    if (mentorState !== undefined && !["LEARN", "CHECK", "CONTRIBUTE"].includes(mentorState)) {
      res.status(400).json({ data: null, error: "mentorState is invalid" });
      return;
    }
    if (overallStatus !== undefined && !["LEARNING", "NEEDS_PRACTICE", "CONTRIBUTION_READY"].includes(overallStatus)) {
      res.status(400).json({ data: null, error: "overallStatus is invalid" });
      return;
    }

    const session = getSession(sessionId);
    if (!session) {
      res.status(404).json({ data: null, error: "Session not found" });
      return;
    }

    const newMentorState = mentorState ?? session.mentor_state;
    const newOverallStatus = overallStatus ?? session.overall_status;

    updateSessionState(sessionId, newMentorState, newOverallStatus);
    const updated = getSession(sessionId);
    res.json({ data: updated, error: null });
  })
);

export default router;
