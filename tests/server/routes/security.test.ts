/**
 * Route tests for the security routes:
 *   POST /api/security/:repoId/preflight
 *   GET  /api/security/:repoId/findings
 *   POST /api/security/:sessionId/check-answer
 *   POST /api/security/:sessionId/contribution-check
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
  insertContributionTask,
} from "../../../server/db/database.js";

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock("../../../server/services/watsonxService.js", () => ({
  chat: vi.fn().mockResolvedValue({
    explanation: "Hard-coded credentials can be extracted from source control.",
    remediation_example: "Use environment variables.",
    knowledge_check_question: "Why should secrets not be hard-coded?",
  }),
  WatsonxError: class WatsonxError extends Error {
    constructor(msg: string) { super(msg); this.name = "WatsonxError"; }
  },
}));

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const DEMO_REPO_ID = "route-test-repo-s01";
const LIVE_REPO_ID = "route-test-repo-s02";
const SESSION_ID = "route-test-sess-s01";
const NOW = Math.floor(Date.now() / 1000);

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  process.env["DB_PATH"] = ":memory:";
  closeDb();
  getDb(":memory:");

  // Demo repo (is_demo=1)
  upsertRepository({
    id: DEMO_REPO_ID,
    github_url: "https://github.com/coderamp/coderamp-demo-app",
    owner: "coderamp",
    name: "coderamp-demo-app",
    default_branch: "main",
    description: null,
    language: "TypeScript",
    stars: 0,
    digest: null,
    analyzed_at: NOW,
    is_demo: 1,
  });

  // Live repo (is_demo=0)
  upsertRepository({
    id: LIVE_REPO_ID,
    github_url: "https://github.com/test/live",
    owner: "test",
    name: "live",
    default_branch: "main",
    description: null,
    language: "TypeScript",
    stars: 0,
    digest: null,
    analyzed_at: NOW,
    is_demo: 0,
  });

  // Session linked to demo repo, with a contribution task
  createSession({
    id: SESSION_ID,
    repository_id: DEMO_REPO_ID,
    created_at: NOW,
    updated_at: NOW,
    mentor_state: "CONTRIBUTE",
    overall_status: "CONTRIBUTION_READY",
  });

  insertContributionTask({
    session_id: SESSION_ID,
    title: "Add input validation to user route",
    description: "Validate request body in src/routes/users.ts",
    difficulty: "beginner",
    relevant_files: JSON.stringify(["src/routes/users.ts"]),
    related_patterns: "Use express-validator",
    related_tests: JSON.stringify(["tests/routes/users.test.ts"]),
    verification_steps: "Run npm test",
    security_considerations: "Sanitize all inputs",
    blast_radius_justification: "Affects only user route validation",
    secure_check_result: null,
    created_at: NOW,
  });

  const securityRouter = (await import("../../../server/routes/security.js")).default;

  const app = express();
  app.use(cors());
  app.use(express.json());
  app.use("/api/security", securityRouter);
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

// ─── POST /api/security/:repoId/preflight ────────────────────────────────────

describe("POST /api/security/:repoId/preflight", () => {
  it("returns 200 with findings for demo repo", async () => {
    const res = await fetch(`${baseUrl}/api/security/${DEMO_REPO_ID}/preflight`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: { findings: unknown[]; disclaimer: string };
      error: null;
    };
    expect(body.error).toBeNull();
    expect(Array.isArray(body.data.findings)).toBe(true);
    expect(typeof body.data.disclaimer).toBe("string");
  });

  it("returns 400 for non-demo repo (live repos run preflight during analyze)", async () => {
    const res = await fetch(`${baseUrl}/api/security/${LIVE_REPO_ID}/preflight`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });

  it("returns 404 for unknown repoId", async () => {
    const res = await fetch(`${baseUrl}/api/security/no-repo/preflight`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(404);
  });
});

// ─── GET /api/security/:repoId/findings ───────────────────────────────────────

describe("GET /api/security/:repoId/findings", () => {
  it("returns 200 with findings and disclaimer for demo repo", async () => {
    const res = await fetch(`${baseUrl}/api/security/${DEMO_REPO_ID}/findings`);
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: { findings: unknown[]; disclaimer: string };
      error: null;
    };
    expect(body.error).toBeNull();
    expect(Array.isArray(body.data.findings)).toBe(true);
    expect(typeof body.data.disclaimer).toBe("string");
    expect(body.data.disclaimer.length).toBeGreaterThan(0);
  });

  it("returns 200 with empty findings for live repo", async () => {
    const res = await fetch(`${baseUrl}/api/security/${LIVE_REPO_ID}/findings`);
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { findings: unknown[] } };
    expect(Array.isArray(body.data.findings)).toBe(true);
  });

  it("returns 404 for unknown repoId", async () => {
    const res = await fetch(`${baseUrl}/api/security/ghost-repo/findings`);
    expect(res.status).toBe(404);
  });
});

// ─── POST /api/security/:sessionId/check-answer ───────────────────────────────

describe("POST /api/security/:sessionId/check-answer", () => {
  it("returns 400 when answer is missing", async () => {
    const res = await fetch(`${baseUrl}/api/security/${SESSION_ID}/check-answer`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
    const body = await res.json() as { error: string };
    expect(body.error).toMatch(/answer is required/i);
  });

  it("returns 200 acknowledgement when answer is provided", async () => {
    const res = await fetch(`${baseUrl}/api/security/${SESSION_ID}/check-answer`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ findingId: 1, answer: "Secrets should use env vars" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: { acknowledged: boolean; sessionId: string };
      error: null;
    };
    expect(body.error).toBeNull();
    expect(body.data.acknowledged).toBe(true);
    expect(body.data.sessionId).toBe(SESSION_ID);
  });

  it("returns 404 for unknown sessionId", async () => {
    const res = await fetch(`${baseUrl}/api/security/no-session/check-answer`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ answer: "test" }),
    });
    expect(res.status).toBe(404);
  });
});

// ─── POST /api/security/:sessionId/contribution-check ─────────────────────────

describe("POST /api/security/:sessionId/contribution-check", () => {
  it("returns 200 with pre-contribution security result", async () => {
    const res = await fetch(`${baseUrl}/api/security/${SESSION_ID}/contribution-check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: { scope_disclaimer: string; findings: unknown[]; tests_identified: boolean };
      error: null;
    };
    expect(body.error).toBeNull();
    expect(typeof body.data.scope_disclaimer).toBe("string");
    expect(body.data.scope_disclaimer.length).toBeGreaterThan(0);
    expect(Array.isArray(body.data.findings)).toBe(true);
    expect(typeof body.data.tests_identified).toBe("boolean");
  });

  it("returns 404 for unknown sessionId", async () => {
    const res = await fetch(`${baseUrl}/api/security/no-session/contribution-check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(404);
  });
});
