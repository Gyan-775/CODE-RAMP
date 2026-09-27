/**
 * POST /api/contribution/:sessionId/generate — generate first-contribution task
 * GET  /api/contribution/:sessionId/task      — retrieve generated task
 */

import { Router } from "express";
import { getSession, getRepository } from "../db/database.js";
import { generateContributionTask, getTask } from "../services/contributionService.js";
import { computeOverallScore } from "../services/knowledgeService.js";
import { asyncRoute } from "../middleware/errorHandler.js";
import type { RepoDigest } from "../../shared/src/types.js";

const router = Router({ mergeParams: true });

// ── POST /api/contribution/:sessionId/generate ────────────────────────────────
router.post(
  "/:sessionId/generate",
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

    const digest = JSON.parse(repo.digest) as RepoDigest;
    const overallScore = computeOverallScore(sessionId);

    const task = await generateContributionTask(sessionId, digest.text);

    res.json({
      data: {
        task,
        overallScore,
        isDemo: repo.is_demo === 1,
      },
      error: null,
    });
  })
);

// ── GET /api/contribution/:sessionId/task ─────────────────────────────────────
router.get(
  "/:sessionId/task",
  asyncRoute(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string };

    if (!getSession(sessionId)) {
      res.status(404).json({ data: null, error: "Session not found" });
      return;
    }

    const task = getTask(sessionId);
    if (!task) {
      res.status(404).json({ data: null, error: "No contribution task found" });
      return;
    }

    res.json({ data: { task }, error: null });
  })
);

export default router;
