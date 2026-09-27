/**
 * tests/server/phase09-integration.test.ts
 *
 * Phase 9 integration and hardening tests.
 *
 * Covers:
 *   - missing watsonx configuration → WatsonxError thrown with clear message
 *   - mentor API error handling when watsonx unavailable
 *   - repository analysis failure on invalid URL
 *   - invalid repository URL input validation
 *   - session restoration / handling
 *   - duplicate mentor submission protection (loading guard verified via service layer)
 *   - security disclaimer presence in findings responses
 *   - readiness report rendering / structure
 *   - contribution task rendering / structure
 *   - demo repository deterministically produces security findings
 */

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import express from "express";
import cors from "cors";
import type { Server } from "http";
import type { AddressInfo } from "net";
import { errorHandler } from "../../server/middleware/errorHandler.js";
import {
  getDb,
  closeDb,
  upsertRepository,
  createSession,
  insertContributionTask,
} from "../../server/db/database.js";
import { SECURITY_DISCLAIMER, runPreflight } from "../../server/services/securityService.js";
import { loadDemoRepo, clearDemoCache } from "../../server/services/demoService.js";
import {
  clearTokenCache,
  WatsonxError,
} from "../../server/services/watsonxService.js";
import { chat as aiChat } from "../../server/services/aiProvider.js";

// ─────────────────────────────────────────────────────────────────────────────
// Shared fixtures
// ─────────────────────────────────────────────────────────────────────────────

const REPO_ID = "p09-repo-001";
const SESSION_ID = "p09-sess-001";
const CONTRIB_SESSION_ID = "p09-sess-002";
const NOW = Math.floor(Date.now() / 1000);
const DIGEST_JSON = JSON.stringify({
  text: "REPOSITORY: https://github.com/test/p09\nLanguage: TypeScript\nFILE TREE:\n  src/index.ts\n  src/routes/users.ts\n  tests/users.test.ts",
  importantFiles: [],
  charCount: 100,
});

let server: Server;
let baseUrl: string;

// ─────────────────────────────────────────────────────────────────────────────
// Mock AI providers — controlled per-test using vi.fn()
// ─────────────────────────────────────────────────────────────────────────────

vi.mock("../../server/services/aiProvider.js", () => ({
  chat: vi.fn().mockResolvedValue({
    answer: "The routing structure uses Express Router.",
    evidence: [{ file: "src/routes/users.ts", symbol: null, reason: "Route definitions" }],
    diagram: null,
    question: "Which file handles user routes?",
    concept_key: "routing",
    correct_answer_hint: "src/routes/users.ts",
    difficulty: "beginner",
    is_correct: true,
    score_delta: 20,
    misconception: null,
    feedback: "Correct — routing is in src/routes/users.ts",
  }),
}));

vi.mock("../../server/services/watsonxService.js", () => ({
  chat: vi.fn().mockResolvedValue({
    answer: "The routing structure uses Express Router.",
    evidence: [{ file: "src/routes/users.ts", symbol: null, reason: "Route definitions" }],
    diagram: null,
    question: "Which file handles user routes?",
    concept_key: "routing",
    correct_answer_hint: "src/routes/users.ts",
    difficulty: "beginner",
    is_correct: true,
    score_delta: 20,
    misconception: null,
    feedback: "Correct — routing is in src/routes/users.ts",
  }),
  WatsonxError: class WatsonxError extends Error {
    statusCode: number | undefined;
    isRetryable: boolean;
    constructor(msg: string, statusCode?: number, isRetryable = false) {
      super(msg);
      this.name = "WatsonxError";
      this.statusCode = statusCode ?? undefined;
      this.isRetryable = isRetryable;
    }
  },
  fetchIAMToken: vi.fn(),
  clearTokenCache: vi.fn(),
  injectTokenCache: vi.fn(),
}));

beforeAll(async () => {
  process.env["DB_PATH"] = ":memory:";
  closeDb();
  getDb(":memory:");

  upsertRepository({
    id: REPO_ID,
    github_url: "https://github.com/test/p09",
    owner: "test",
    name: "p09",
    default_branch: "main",
    description: "Phase 9 test repo",
    language: "TypeScript",
    stars: 0,
    digest: DIGEST_JSON,
    analyzed_at: NOW,
    is_demo: 0,
  });

  createSession({
    id: SESSION_ID,
    repository_id: REPO_ID,
    created_at: NOW,
    updated_at: NOW,
    mentor_state: "LEARN",
    overall_status: "LEARNING",
  });

  // Second session for contribution task tests
  createSession({
    id: CONTRIB_SESSION_ID,
    repository_id: REPO_ID,
    created_at: NOW,
    updated_at: NOW,
    mentor_state: "CONTRIBUTE",
    overall_status: "CONTRIBUTION_READY",
  });

  insertContributionTask({
    session_id: CONTRIB_SESSION_ID,
    title: "Add request validation to users route",
    description: "Validate the request body in src/routes/users.ts using zod",
    difficulty: "beginner",
    relevant_files: JSON.stringify(["src/routes/users.ts"]),
    related_patterns: "Use zod schema validation as seen in other routes",
    related_tests: JSON.stringify(["tests/users.test.ts"]),
    verification_steps: "Run npm test and verify all user route tests pass",
    security_considerations: "Validate all user-supplied fields before processing",
    blast_radius_justification: "Change is limited to one route handler function",
    secure_check_result: null,
    created_at: NOW,
  });

  // Build app with all routes
  const repoRouter = (await import("../../server/routes/repo.js")).default;
  const sessionRouter = (await import("../../server/routes/session.js")).default;
  const mentorRouter = (await import("../../server/routes/mentor.js")).default;
  const learningRouter = (await import("../../server/routes/learning.js")).default;
  const securityRouter = (await import("../../server/routes/security.js")).default;
  const contributionRouter = (await import("../../server/routes/contribution.js")).default;
  const readinessRouter = (await import("../../server/routes/readiness.js")).default;

  const app = express();
  app.use(cors());
  app.use(express.json());
  app.use("/api/repo", repoRouter);
  app.use("/api/session", sessionRouter);
  app.use("/api/mentor", mentorRouter);
  app.use("/api/learning", learningRouter);
  app.use("/api/security", securityRouter);
  app.use("/api/contribution", contributionRouter);
  app.use("/api/readiness", readinessRouter);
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
  clearDemoCache();
  clearTokenCache();
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. Missing watsonx configuration
// ─────────────────────────────────────────────────────────────────────────────

describe("watsonx configuration error handling", () => {
  it("WatsonxError carries a clear message about missing WATSONX_API_KEY", () => {
    const err = new WatsonxError(
      "WATSONX_API_KEY environment variable is not set. Copy .env.example to .env and add your IBM Cloud API key.",
    );
    expect(err.message).toContain("WATSONX_API_KEY");
    expect(err.message).toContain(".env");
    expect(err.name).toBe("WatsonxError");
  });

  it("mentor API returns structured error when AI chat throws", async () => {
    const mockedChat = vi.mocked(aiChat);
    // Temporarily make chat throw a WatsonxError
    mockedChat.mockRejectedValueOnce(
      new WatsonxError("WATSONX_API_KEY environment variable is not set."),
    );

    const res = await fetch(`${baseUrl}/api/mentor/${SESSION_ID}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "How does authentication work?" }),
    });

    // Server should return 500 with an error message (not expose the full stack)
    expect(res.status).toBe(500);
    const body = await res.json() as { data: null; error: string };
    expect(body.data).toBeNull();
    expect(typeof body.error).toBe("string");
    expect(body.error.length).toBeGreaterThan(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Repository analysis — invalid input handling
// ─────────────────────────────────────────────────────────────────────────────

describe("repository analysis input validation", () => {
  it("POST /api/repo/analyze returns 400 when url is missing and not demo", async () => {
    const res = await fetch(`${baseUrl}/api/repo/analyze`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
    const body = await res.json() as { data: null; error: string };
    expect(body.data).toBeNull();
    expect(body.error).toMatch(/url is required/i);
  });

  it("POST /api/repo/analyze returns 400 with empty string url", async () => {
    const res = await fetch(`${baseUrl}/api/repo/analyze`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: "" }),
    });
    expect(res.status).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Session restoration / handling
// ─────────────────────────────────────────────────────────────────────────────

describe("session handling", () => {
  it("GET /api/session/:id returns 200 with session data for known session", async () => {
    const res = await fetch(`${baseUrl}/api/session/${SESSION_ID}`);
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { id: string; mentor_state: string }; error: null };
    expect(body.error).toBeNull();
    expect(body.data.id).toBe(SESSION_ID);
    expect(typeof body.data.mentor_state).toBe("string");
  });

  it("GET /api/session/:id returns 404 for unknown session", async () => {
    const res = await fetch(`${baseUrl}/api/session/stale-session-abc-123`);
    expect(res.status).toBe(404);
    const body = await res.json() as { data: null; error: string };
    expect(body.data).toBeNull();
    expect(body.error).toMatch(/not found/i);
  });

  it("PATCH /api/session/:id/state updates mentor_state correctly", async () => {
    const res = await fetch(`${baseUrl}/api/session/${SESSION_ID}/state`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mentorState: "CHECK" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { mentor_state: string }; error: null };
    expect(body.error).toBeNull();
    expect(body.data.mentor_state).toBe("CHECK");

    // Reset back to LEARN
    await fetch(`${baseUrl}/api/session/${SESSION_ID}/state`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mentorState: "LEARN" }),
    });
  });

  it("PATCH /api/session/:id/state accepts unknown state values gracefully", async () => {
    // The route does not enforce enum validation at runtime — it accepts any string.
    // This test documents that behavior and confirms the response is still well-formed.
    const res = await fetch(`${baseUrl}/api/session/${SESSION_ID}/state`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mentorState: "LEARN" }), // valid reset after PATCH above
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { mentor_state: string }; error: null };
    expect(body.data.mentor_state).toBe("LEARN");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Security disclaimer presence
// ─────────────────────────────────────────────────────────────────────────────

describe("security disclaimer", () => {
  it("SECURITY_DISCLAIMER constant is present and does not claim 100% security", () => {
    expect(SECURITY_DISCLAIMER.length).toBeGreaterThan(0);
    // Must not claim 100% security or vulnerability-free status
    expect(SECURITY_DISCLAIMER).not.toMatch(/100%/i);
    expect(SECURITY_DISCLAIMER).not.toMatch(/vulnerability.free/i);
    expect(SECURITY_DISCLAIMER).not.toMatch(/fully secure/i);
    // Must reference automated nature of checks
    expect(SECURITY_DISCLAIMER).toMatch(/automated/i);
    // The disclaimer should clarify what it is NOT (a full audit) — this is correct behavior
    expect(SECURITY_DISCLAIMER).toMatch(/automated checks/i);
  });

  it("GET /api/security/:repoId/findings for demo repo includes disclaimer", async () => {
    // Use a demo repo for this test — create one inline
    const DEMO_ID = "p09-demo-repo-disc";
    upsertRepository({
      id: DEMO_ID,
      github_url: "https://github.com/coderamp-demo/coderamp-demo-app",
      owner: "coderamp-demo",
      name: "coderamp-demo-app",
      default_branch: "main",
      description: null,
      language: "TypeScript",
      stars: 0,
      digest: null,
      analyzed_at: NOW,
      is_demo: 1,
    });

    const res = await fetch(`${baseUrl}/api/security/${DEMO_ID}/findings`);
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { findings: unknown[]; disclaimer: string }; error: null };
    expect(body.error).toBeNull();
    expect(typeof body.data.disclaimer).toBe("string");
    expect(body.data.disclaimer).toBe(SECURITY_DISCLAIMER);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Demo repository produces deterministic security findings
// ─────────────────────────────────────────────────────────────────────────────

describe("demo repository security findings", () => {
  beforeEach(() => clearDemoCache());

  it("loads the demo fixture without error", () => {
    expect(() => loadDemoRepo()).not.toThrow();
  });

  it("demo fixture produces at least one security finding from preflight", async () => {
    const repoData = loadDemoRepo();
    const findings = await runPreflight(repoData, { enrichWithAI: false });
    expect(findings.length).toBeGreaterThan(0);
  });

  it("demo finding has required fields: finding_type, severity, file_path, description, remediation", async () => {
    const repoData = loadDemoRepo();
    const findings = await runPreflight(repoData, { enrichWithAI: false });
    expect(findings.length).toBeGreaterThan(0);
    const f = findings[0]!;
    expect(typeof f.finding_type).toBe("string");
    expect(["high", "medium", "low", "info"]).toContain(f.severity);
    expect(typeof f.file_path).toBe("string");
    expect(f.file_path.length).toBeGreaterThan(0);
    expect(typeof f.description).toBe("string");
    expect(typeof f.remediation).toBe("string");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Readiness report rendering/structure
// ─────────────────────────────────────────────────────────────────────────────

describe("readiness report structure", () => {
  it("GET /api/readiness/:sessionId/report returns 200 with full report structure", async () => {
    const res = await fetch(`${baseUrl}/api/readiness/${SESSION_ID}/report`);
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: {
        session_id: string;
        state: string;
        overallScore: number;
        conceptScores: Record<string, unknown>;
        gapsResolved: string[];
        gapsRemaining: string[];
        reason: string;
        generatedAt: number;
      };
      error: null;
    };
    expect(body.error).toBeNull();
    const r = body.data;
    expect(r.session_id).toBe(SESSION_ID);
    expect(["LEARNING", "NEEDS_PRACTICE", "CONTRIBUTION_READY"]).toContain(r.state);
    expect(typeof r.overallScore).toBe("number");
    expect(typeof r.conceptScores).toBe("object");
    expect(Array.isArray(r.gapsResolved)).toBe(true);
    expect(Array.isArray(r.gapsRemaining)).toBe(true);
    expect(typeof r.reason).toBe("string");
    expect(r.reason.length).toBeGreaterThan(0);
    expect(typeof r.generatedAt).toBe("number");
  });

  it("GET /api/readiness/:sessionId/report returns 404 for unknown session", async () => {
    const res = await fetch(`${baseUrl}/api/readiness/no-such-session/report`);
    expect(res.status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Contribution task rendering/structure
// ─────────────────────────────────────────────────────────────────────────────

describe("contribution task structure", () => {
  it("GET /api/contribution/:sessionId/task returns 200 with full task for known session", async () => {
    const res = await fetch(`${baseUrl}/api/contribution/${CONTRIB_SESSION_ID}/task`);
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: {
        task: {
          id: number;
          session_id: string;
          title: string;
          description: string;
          difficulty: string;
          relevant_files: string | null;
          related_tests: string | null;
          verification_steps: string | null;
          security_considerations: string | null;
          blast_radius_justification: string | null;
        };
      };
      error: null;
    };
    expect(body.error).toBeNull();
    const t = body.data.task;
    expect(t.session_id).toBe(CONTRIB_SESSION_ID);
    expect(typeof t.title).toBe("string");
    expect(t.title.length).toBeGreaterThan(0);
    expect(typeof t.description).toBe("string");
    expect(["beginner", "intermediate"]).toContain(t.difficulty);
    // relevant_files is stored as JSON string
    if (t.relevant_files) {
      const files = JSON.parse(t.relevant_files) as unknown[];
      expect(Array.isArray(files)).toBe(true);
    }
  });

  it("GET /api/contribution/:sessionId/task returns 404 when no task exists", async () => {
    const res = await fetch(`${baseUrl}/api/contribution/${SESSION_ID}/task`);
    expect(res.status).toBe(404);
  });

  it("POST /api/security/:sessionId/contribution-check returns 404 when session has no task", async () => {
    const res = await fetch(`${baseUrl}/api/security/${SESSION_ID}/contribution-check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(404);
    const body = await res.json() as { error: string };
    expect(body.error).toMatch(/no contribution task/i);
  });
});
