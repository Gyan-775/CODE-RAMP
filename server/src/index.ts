import dotenv from "dotenv";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import type { Request, Response } from "express";
import { getDb } from "../db/database.js";
import { createCorsMiddleware } from "../middleware/cors.js";
import { requestLogger } from "../middleware/requestLogger.js";
import { errorHandler } from "../middleware/errorHandler.js";
import { requestId, securityHeaders, rateLimit } from "../middleware/security.js";
import { configuredProvider } from "../services/aiProvider.js";

const serverDir = path.dirname(fileURLToPath(import.meta.url));
const dotenvPaths = [
  path.resolve(serverDir, "../../.env"),
  path.resolve(serverDir, "../../../../.env"),
];
const dotenvPath = dotenvPaths.find((candidate) => existsSync(candidate)) ?? dotenvPaths[0]!;
dotenv.config({ path: dotenvPath, override: true });

// ── Startup configuration check ───────────────────────────────────────────────
const isDemo = process.env["USE_DEMO"] === "true";
const provider = configuredProvider();

if (isDemo) {
  console.log(
    "[config] 🎯 Demo mode active (USE_DEMO=true). " +
    "Using bundled fixture data — no external AI or GitHub calls required.",
  );
} else if (provider === "nvidia" || provider === "freellmapi") {
  const apiKey = provider === "freellmapi"
    ? process.env["AI_API_KEY"]
    : process.env["AI_API_KEY"] ?? process.env["NVIDIA_API_KEY"];
  if (!apiKey) {
    console.warn("[config] AI_API_KEY is not set; live AI requests will return a configuration error.");
  } else {
    const model = provider === "freellmapi"
      ? process.env["AI_MODEL"] ?? "nvidia/nemotron-3-ultra-550b-a55b:free"
      : process.env["AI_MODEL"] ?? process.env["NVIDIA_MODEL"] ?? "nvidia/nemotron-3.5-lightning-30b-a3b";
    console.log(`[config] ${provider} live mode active (model: ${model}).`);
  }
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
app.use(createCorsMiddleware());
app.use(express.json({ limit: "64kb" }));
app.use(requestId);
app.use(securityHeaders);
app.use(rateLimit);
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
