/**
 * Route tests for the learning routes:
 *   POST /api/learning/:sessionId/check
 *   POST /api/learning/:sessionId/answer
 *   GET  /api/learning/:sessionId/gaps
 *   GET  /api/learning/:sessionId/progress
 */

import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import express from "express";
import cors from "cors";
import type { Server } from "http";
import type { AddressInfo } from "net";
import { errorHandler } from "../../../server/middleware/errorHandler.js";
import {
  getDb,
  closeDb,
  upsertRepository,
  createSession,
  insertAssessmentQuestion,
  getAssessmentQuestion,
} from "../../../server/db/database.js";

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock("../../../server/services/aiProvider.js", () => ({
  chat: vi.fn().mockResolvedValue({
    question: "Which file defines the Express router in this repository?",
    concept_key: "routing",
    correct_answer_hint: "src/routes/index.ts",
    difficulty: "beginner",
    is_correct: true,
    score_delta: 20,
    misconception: null,
    feedback: "Correct! The routes are defined in src/routes/index.ts.",
    answer: "Routes are in src/routes/index.ts.",
    evidence: [],
    diagram: null,
  }),
}));

vi.mock("../../../server/services/watsonxService.js", () => ({
  chat: vi.fn().mockResolvedValue({
    question: "Which file defines the Express router in this repository?",
    concept_key: "routing",
    correct_answer_hint: "src/routes/index.ts",
    difficulty: "beginner",
    is_correct: true,
    score_delta: 20,
    misconception: null,
    feedback: "Correct! The routes are defined in src/routes/index.ts.",
    answer: "Routes are in src/routes/index.ts.",
    evidence: [],
    diagram: null,
  }),
  WatsonxError: class WatsonxError extends Error {
    constructor(msg: string) { super(msg); this.name = "WatsonxError"; }
  },
}));

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const REPO_ID = "route-test-repo-l01";
const SESSION_ID = "route-test-sess-l01";
const OTHER_SESSION_ID = "route-test-sess-l01-other";
const DIGEST_JSON = JSON.stringify({
  text: "REPOSITORY: https://github.com/test/l\nLanguage: TypeScript",
  importantFiles: [],
  charCount: 50,
});

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  process.env["DB_PATH"] = ":memory:";
  closeDb();
  getDb(":memory:");

  upsertRepository({
    id: REPO_ID,
    github_url: "https://github.com/test/l",
    owner: "test",
    name: "l",
    default_branch: "main",
    description: null,
    language: "TypeScript",
    stars: 0,
    digest: DIGEST_JSON,
    analyzed_at: null,
    is_demo: 0,
  });

  const now = Math.floor(Date.now() / 1000);
  createSession({
    id: SESSION_ID,
    repository_id: REPO_ID,
    created_at: now,
    updated_at: now,
    mentor_state: "CHECK",
    overall_status: "LEARNING",
  });

  createSession({
    id: OTHER_SESSION_ID,
    repository_id: REPO_ID,
    created_at: now,
    updated_at: now,
    mentor_state: "CHECK",
    overall_status: "LEARNING",
  });
  insertAssessmentQuestion({
    session_id: OTHER_SESSION_ID,
    concept_key: "routing",
    question_text: "Question owned by another session?",
    correct_answer_hint: "hint",
    created_at: Date.now(),
  });

  const learningRouter = (await import("../../../server/routes/learning.js")).default;

  const app = express();
  app.use(cors());
  app.use(express.json());
  app.use("/api/learning", learningRouter);
  app.use(errorHandler);

  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://localhost:${addr.port}`;
});

afterAll(() => {
  server.close();
  closeDb();
});

// ─── POST /api/learning/:sessionId/check ──────────────────────────────────────

describe("POST /api/learning/:sessionId/check", () => {
  it("returns 200 with a check reply", async () => {
    const res = await fetch(`${baseUrl}/api/learning/${SESSION_ID}/check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: { role: string; mentor_state: string };
      error: null;
    };
    expect(body.error).toBeNull();
    expect(body.data.role).toBe("assistant");
    expect(body.data.mentor_state).toBe("CHECK");
  });

  it("returns 404 for unknown sessionId", async () => {
    const res = await fetch(`${baseUrl}/api/learning/no-session/check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(404);
    const body = await res.json() as { data: null; error: string };
    expect(body.error).toMatch(/session not found/i);
  });
});

// ─── POST /api/learning/:sessionId/answer ────────────────────────────────────

describe("POST /api/learning/:sessionId/answer", () => {
  it("returns 400 when questionId is missing", async () => {
    const res = await fetch(`${baseUrl}/api/learning/${SESSION_ID}/answer`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ answer: "My answer" }),
    });
    expect(res.status).toBe(400);
    const body = await res.json() as { data: null; error: string };
    expect(body.error).toMatch(/questionId.*answer/i);
  });

  it("returns 400 when answer is missing", async () => {
    const res = await fetch(`${baseUrl}/api/learning/${SESSION_ID}/answer`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ questionId: 1 }),
    });
    expect(res.status).toBe(400);
  });

  it("rejects a question belonging to a different session", async () => {
    const row = getDb().prepare(
      "SELECT id FROM assessment_questions WHERE session_id = ?",
    ).get(OTHER_SESSION_ID) as { id: number } | undefined;
    if (!row) throw new Error("Missing cross-session question fixture");
    const res = await fetch(`${baseUrl}/api/learning/${SESSION_ID}/answer`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ questionId: row.id, answer: "A valid answer" }),
    });
    expect(res.status).toBe(404);
    const body = await res.json() as { data: null; error: string };
    expect(body.error).toMatch(/question not found/i);
    expect(getAssessmentQuestion(row.id)?.session_id).toBe(OTHER_SESSION_ID);
  });

  it("returns 400 for an overlong answer before calling AI", async () => {
    const res = await fetch(`${baseUrl}/api/learning/${SESSION_ID}/answer`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ questionId: 1, answer: "a".repeat(4001) }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 404 for unknown sessionId", async () => {
    const res = await fetch(`${baseUrl}/api/learning/no-session/answer`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ questionId: 1, answer: "test" }),
    });
    expect(res.status).toBe(404);
  });
});

// ─── GET /api/learning/:sessionId/gaps ────────────────────────────────────────

describe("GET /api/learning/:sessionId/gaps", () => {
  it("returns 200 with openGaps and allGaps arrays", async () => {
    const res = await fetch(`${baseUrl}/api/learning/${SESSION_ID}/gaps`);
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: { openGaps: unknown[]; allGaps: unknown[] };
      error: null;
    };
    expect(body.error).toBeNull();
    expect(Array.isArray(body.data.openGaps)).toBe(true);
    expect(Array.isArray(body.data.allGaps)).toBe(true);
  });

  it("returns 404 for unknown sessionId", async () => {
    const res = await fetch(`${baseUrl}/api/learning/no-session/gaps`);
    expect(res.status).toBe(404);
  });
});

// ─── GET /api/learning/:sessionId/progress ────────────────────────────────────

describe("GET /api/learning/:sessionId/progress", () => {
  it("returns 200 with concepts, overallScore, and weakest arrays", async () => {
    const res = await fetch(`${baseUrl}/api/learning/${SESSION_ID}/progress`);
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: { concepts: unknown[]; overallScore: number; weakest: unknown[] };
      error: null;
    };
    expect(body.error).toBeNull();
    expect(Array.isArray(body.data.concepts)).toBe(true);
    expect(typeof body.data.overallScore).toBe("number");
    expect(Array.isArray(body.data.weakest)).toBe(true);
  });

  it("returns 404 for unknown sessionId", async () => {
    const res = await fetch(`${baseUrl}/api/learning/no-session/progress`);
    expect(res.status).toBe(404);
  });
});
