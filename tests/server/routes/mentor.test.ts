/**
 * Route tests for the mentor routes:
 *   POST /api/mentor/:sessionId/message
 *   GET  /api/mentor/:sessionId/history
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
  getSession,
} from "../../../server/db/database.js";

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock("../../../server/services/aiProvider.js", () => ({
  chat: vi.fn().mockResolvedValue({
    answer: "The auth middleware validates JWTs.",
    evidence: [{ file: "src/middleware/auth.ts", symbol: null, reason: "JWT handling" }],
    diagram: null,
    question: "Which file handles JWT?",
    concept_key: "authentication",
    correct_answer_hint: "src/middleware/auth.ts",
    difficulty: "beginner",
    is_correct: true,
    score_delta: 20,
    misconception: null,
    feedback: "Correct!",
  }),
}));

vi.mock("../../../server/services/watsonxService.js", () => ({
  chat: vi.fn().mockResolvedValue({
    answer: "The auth middleware validates JWTs.",
    evidence: [{ file: "src/middleware/auth.ts", symbol: null, reason: "JWT handling" }],
    diagram: null,
    question: "Which file handles JWT?",
    concept_key: "authentication",
    correct_answer_hint: "src/middleware/auth.ts",
    difficulty: "beginner",
    is_correct: true,
    score_delta: 20,
    misconception: null,
    feedback: "Correct!",
  }),
  WatsonxError: class WatsonxError extends Error {
    constructor(msg: string) { super(msg); this.name = "WatsonxError"; }
  },
}));

// ─── Shared test fixtures ─────────────────────────────────────────────────────

const REPO_ID = "route-test-repo-m01";
const SESSION_ID = "route-test-sess-m01";
// Session that starts in CHECK state (simulates a restored/stale session)
const CHECK_SESSION_ID = "route-test-sess-m01-check";
const DIGEST_JSON = JSON.stringify({
  text: "REPOSITORY: https://github.com/test/m\nLanguage: TypeScript",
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
    github_url: "https://github.com/test/m",
    owner: "test",
    name: "m",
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
    mentor_state: "LEARN",
    overall_status: "LEARNING",
  });

  // Session already in CHECK state on the server (stale/restored scenario)
  createSession({
    id: CHECK_SESSION_ID,
    repository_id: REPO_ID,
    created_at: now,
    updated_at: now,
    mentor_state: "CHECK",
    overall_status: "LEARNING",
  });

  const mentorRouter = (await import("../../../server/routes/mentor.js")).default;

  const app = express();
  app.use(cors());
  app.use(express.json());
  app.use("/api/mentor", mentorRouter);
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

// ─── POST /api/mentor/:sessionId/message ──────────────────────────────────────

describe("POST /api/mentor/:sessionId/message", () => {
  it("returns 400 when message is missing", async () => {
    const res = await fetch(`${baseUrl}/api/mentor/${SESSION_ID}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
    const body = await res.json() as { data: null; error: string };
    expect(body.data).toBeNull();
    expect(body.error).toMatch(/message is required/i);
  });

  it("returns 400 when message is blank whitespace", async () => {
    const res = await fetch(`${baseUrl}/api/mentor/${SESSION_ID}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "   " }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown sessionId", async () => {
    const res = await fetch(`${baseUrl}/api/mentor/no-such-session/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Hello?" }),
    });
    expect(res.status).toBe(404);
    const body = await res.json() as { data: null; error: string };
    expect(body.error).toMatch(/session not found/i);
  });

  it("returns 200 with mentor reply in LEARN state", async () => {
    const res = await fetch(`${baseUrl}/api/mentor/${SESSION_ID}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "How does authentication work?" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: { role: string; content: string; mentor_state: string };
      error: null;
    };
    expect(body.error).toBeNull();
    expect(body.data.role).toBe("assistant");
    expect(body.data.mentor_state).toBe("LEARN");
    expect(typeof body.data.content).toBe("string");
  });

  it("response envelope uses { data, error: null } shape", async () => {
    const res = await fetch(`${baseUrl}/api/mentor/${SESSION_ID}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "What is the routing structure?" }),
    });
    const body = await res.json() as { data: unknown; error: unknown };
    expect("data" in body).toBe(true);
    expect("error" in body).toBe(true);
    expect(body.error).toBeNull();
  });
});

// ─── GET /api/mentor/:sessionId/history ───────────────────────────────────────

describe("GET /api/mentor/:sessionId/history", () => {
  it("returns 200 with messages array", async () => {
    const res = await fetch(`${baseUrl}/api/mentor/${SESSION_ID}/history`);
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { messages: unknown[] }; error: null };
    expect(body.error).toBeNull();
    expect(Array.isArray(body.data.messages)).toBe(true);
  });

  it("returns 404 for unknown sessionId", async () => {
    const res = await fetch(`${baseUrl}/api/mentor/ghost-session/history`);
    expect(res.status).toBe(404);
  });
});

// ─── State mismatch regression tests ─────────────────────────────────────────

describe("POST /api/mentor/:sessionId/message — state mismatch recovery", () => {
  it("LEARN + no questionId → succeeds with 200 (normal learn flow)", async () => {
    // This is the core regression: a LEARN state message must never require questionId
    const res = await fetch(`${baseUrl}/api/mentor/${SESSION_ID}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "How does authentication work in this repository?" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { role: string; mentor_state: string }; error: null };
    expect(body.error).toBeNull();
    expect(body.data.role).toBe("assistant");
    expect(body.data.mentor_state).toBe("LEARN");
  });

  it("CHECK + no questionId → recovers to LEARN, returns 200 with learn reply", async () => {
    // The session starts in CHECK state on the server but the client sends no questionId.
    // This used to return 400 "questionId is required in CHECK state" — the bug.
    const res = await fetch(`${baseUrl}/api/mentor/${CHECK_SESSION_ID}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "How does authentication work in this repository?" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { role: string; mentor_state: string }; error: null };
    expect(body.error).toBeNull();
    expect(body.data.role).toBe("assistant");
    // Server must have recovered to LEARN
    expect(body.data.mentor_state).toBe("LEARN");
  });

  it("CHECK + no questionId → session state is reset to LEARN on the server", async () => {
    // After the recovery, the session's mentor_state must be LEARN in the DB
    const session = getSession(CHECK_SESSION_ID);
    // The previous test triggered the recovery — state should now be LEARN
    expect(session?.mentor_state).toBe("LEARN");
  });

  it("response from CHECK recovery does not expose 'questionId is required' error", async () => {
    // Create a fresh CHECK session for this isolation test
    const now = Math.floor(Date.now() / 1000);
    const isolatedId = "route-test-sess-check-isolation";
    createSession({
      id: isolatedId,
      repository_id: REPO_ID,
      created_at: now,
      updated_at: now,
      mentor_state: "CHECK",
      overall_status: "LEARNING",
    });

    const res = await fetch(`${baseUrl}/api/mentor/${isolatedId}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "What is the project structure?" }),
    });
    const body = await res.json() as { data: unknown; error: string | null };
    expect(body.error).toBeNull();
    expect(res.status).toBe(200);
  });
});
