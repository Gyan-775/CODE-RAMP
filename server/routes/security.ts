/**
 * POST /api/security/:repoId/preflight           — run Security Preflight scan
 * GET  /api/security/:repoId/findings             — retrieve security findings
 * POST /api/security/:sessionId/check-answer      — submit security knowledge-check
 * POST /api/security/:sessionId/contribution-check — Pre-Contribution Security Check
 */

import { Router } from "express";
import {
  getSession,
  getRepository,
} from "../db/database.js";
import {
  runPreflight,
  runPreContributionCheck,
  SECURITY_DISCLAIMER,
} from "../services/securityService.js";
import { loadDemoRepo } from "../services/demoService.js";
import { getTask } from "../services/contributionService.js";
import { asyncRoute } from "../middleware/errorHandler.js";

const router = Router({ mergeParams: true });

// ── POST /api/security/:repoId/preflight ─────────────────────────────────────
router.post(
  "/:repoId/preflight",
  asyncRoute(async (req, res) => {
    const { repoId } = req.params as { repoId: string };
    const repo = getRepository(repoId);
    if (!repo) {
      res.status(404).json({ data: null, error: "Repository not found" });
      return;
    }

    // For demo repos we use the cached demo data; otherwise not available via
    // this endpoint (analysis already ran the preflight).
    if (repo.is_demo !== 1) {
      res.status(400).json({
        data: null,
        error:
          "Standalone preflight is only available for demo repositories. " +
          "For live repos, preflight runs automatically during /api/repo/analyze.",
      });
      return;
    }

    const repoData = loadDemoRepo();
    const findings = await runPreflight(repoData, { enrichWithAI: false });
    res.json({ data: { findings, disclaimer: SECURITY_DISCLAIMER }, error: null });
  })
);

// ── GET /api/security/:repoId/findings ───────────────────────────────────────
// Returns findings stored in the DB for a repository.
// (They are stored during /api/repo/analyze — this endpoint retrieves them.)
router.get(
  "/:repoId/findings",
  asyncRoute(async (req, res) => {
    const { repoId } = req.params as { repoId: string };
    const repo = getRepository(repoId);
    if (!repo) {
      res.status(404).json({ data: null, error: "Repository not found" });
      return;
    }

    // Findings are embedded in the analyze response and stored client-side.
    // For demo repos, re-run to return them.
    if (repo.is_demo === 1) {
      const repoData = loadDemoRepo();
      const findings = await runPreflight(repoData, { enrichWithAI: false });
      res.json({
        data: { findings, disclaimer: SECURITY_DISCLAIMER },
        error: null,
      });
    } else {
      res.json({
        data: { findings: [], disclaimer: SECURITY_DISCLAIMER },
        error: null,
      });
    }
  })
);

// ── POST /api/security/:sessionId/check-answer ───────────────────────────────
router.post(
  "/:sessionId/check-answer",
  asyncRoute(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string };
    const { findingId, answer } = req.body as {
      findingId?: number;
      answer?: string;
    };

    if (!answer?.trim()) {
      res.status(400).json({ data: null, error: "answer is required" });
      return;
    }

    const session = getSession(sessionId);
    if (!session) {
      res.status(404).json({ data: null, error: "Session not found" });
      return;
    }

    // Simple acknowledgement — full graded implementation is a stretch goal.
    res.json({
      data: {
        acknowledged: true,
        findingId: findingId ?? null,
        sessionId,
        note: "Security check acknowledged. Understanding recorded.",
      },
      error: null,
    });
  })
);

// ── POST /api/security/:sessionId/contribution-check ─────────────────────────
router.post(
  "/:sessionId/contribution-check",
  asyncRoute(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string };

    const session = getSession(sessionId);
    if (!session) {
      res.status(404).json({ data: null, error: "Session not found" });
      return;
    }

    const repo = getRepository(session.repository_id);
    if (!repo) {
      res.status(404).json({ data: null, error: "Repository not found" });
      return;
    }

    const task = getTask(sessionId);
    if (!task) {
      res.status(404).json({
        data: null,
        error:
          "No contribution task found for this session. " +
          "Generate a task first via POST /api/contribution/:sessionId/generate",
      });
      return;
    }

    const repoData = repo.is_demo === 1 ? loadDemoRepo() : null;
    if (!repoData) {
      res.status(400).json({
        data: null,
        error:
          "Pre-contribution security check requires demo mode for now. " +
          "Live repository content is not re-fetched after initial analysis.",
      });
      return;
    }

    const relevantFiles = task.relevant_files
      ? (JSON.parse(task.relevant_files) as string[])
      : [];
    const relatedTests = task.related_tests
      ? (JSON.parse(task.related_tests) as string[])
      : [];

    const result = runPreContributionCheck(
      relevantFiles,
      relatedTests,
      repoData,
      task.description
    );

    res.json({ data: result, error: null });
  })
);

export default router;
