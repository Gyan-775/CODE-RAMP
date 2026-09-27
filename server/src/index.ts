import "dotenv/config";
import express from "express";
import cors from "cors";
import type { Request, Response } from "express";
import { getDb } from "../db/database.js";
import { requestLogger } from "../middleware/requestLogger.js";
import { errorHandler } from "../middleware/errorHandler.js";

// ── Startup configuration check ───────────────────────────────────────────────
const isDemo = process.env["USE_DEMO"] === "true";
const provider = (process.env["AI_PROVIDER"] ?? "gemini").toLowerCase();

if (isDemo) {
  console.log(
    "[config] 🎯 Demo mode active (USE_DEMO=true). " +
    "Using bundled fixture data — no external AI or GitHub calls required.",
  );
} else if (provider === "gemini") {
  if (!process.env["GEMINI_API_KEY"]) {
    console.warn(
      "[config] ⚠️  GEMINI_API_KEY is not set.\n" +
      "[config]    Repository analysis and deterministic features work without it.\n" +
      "[config]    Live AI Mentor will return a configuration error when called.\n" +
      "[config]    Set GEMINI_API_KEY in .env to enable the live Mentor.",
    );
  } else {
    console.log(
      `[config] ✅ Gemini live mode active (model: ${process.env["GEMINI_MODEL"] ?? "gemini-3.8-flash"}).`,
    );
  }
}

// ── Route imports ─────────────────────────────────────────────────────────────
import repoRouter from "../routes/repo.js";
import sessionRouter from "../routes/session.js";
import mentorRouter from "../routes/mentor.js";
import learningRouter from "../routes/learning.js";
import securityRouter from "../routes/security.js";
import contributionRouter from "../routes/contribution.js";
import readinessRouter from "../routes/readiness.js";

const app = express();
const PORT = process.env["PORT"] ?? "3001";

// ── Database ──────────────────────────────────────────────────────────────────
getDb();
console.log("[db] initialized");

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(requestLogger);

// ── Routes ────────────────────────────────────────────────────────────────────
app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});

app.use("/api/repo", repoRouter);
app.use("/api/session", sessionRouter);
app.use("/api/mentor", mentorRouter);
app.use("/api/learning", learningRouter);
app.use("/api/security", securityRouter);
app.use("/api/contribution", contributionRouter);
app.use("/api/readiness", readinessRouter);

// ── Error handler (must be last) ──────────────────────────────────────────────
app.use(errorHandler);

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(Number(PORT), () => {
  console.log(`[server] listening on http://localhost:${PORT}`);
});

export default app;
