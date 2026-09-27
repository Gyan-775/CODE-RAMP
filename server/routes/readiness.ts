/**
 * GET /api/readiness/:sessionId/report — retrieve or generate the Readiness Report
 */

import { Router } from "express";
import { getSession } from "../db/database.js";
import {
  generateAndSaveReadinessReport,
  getReport,
} from "../services/readinessService.js";
import { asyncRoute } from "../middleware/errorHandler.js";

const router = Router({ mergeParams: true });

// ── GET /api/readiness/:sessionId/report ─────────────────────────────────────
router.get(
  "/:sessionId/report",
  asyncRoute(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string };

    if (!getSession(sessionId)) {
      res.status(404).json({ data: null, error: "Session not found" });
      return;
    }

    // Always regenerate — ensures the report reflects the latest concept scores.
    const report = generateAndSaveReadinessReport(sessionId);
    res.json({ data: report, error: null });
  })
);

export default router;
