/**
 * Route tests for the contribution routes:
 *   POST /api/contribution/:sessionId/generate
 *   GET  /api/contribution/:sessionId/task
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

vi.mock("../../../server/services/aiProvider.js", () => ({
  chat: vi.fn().mockResolvedValue({
    title: "Add input validation to userController",
    description: "Validate request body in src/controllers/userController.ts using zod",
    why_suitable: "Developer understands routing and authentication concepts",
    expected_difficulty: "beginner",
    relevant_files: ["src/controllers/userController.ts"],
    existing_patterns: "Follow the zod validation pattern in src/middleware/validate.ts",
    related_tests: ["tests/controllers/userController.test.ts"],
    verification_steps: "Run npm test and verify 400 is returned on invalid input",
    security_considerations: "Always validate before processing",
    blast_radius_justification: "Only affects user controller validation, no DB schema changes",
  }),
}));

vi.mock("../../../server/services/watsonxService.js", () => ({
  chat: vi.fn().mockResolvedValue({
    title: "Add input validation to userController",
    description: "Validate request body in src/controllers/userController.ts using zod",
    why_suitable: "Developer understands routing and authentication concepts",
    expected_difficulty: "beginner",
    relevant_files: ["src/controllers/userController.ts"],
    existing_patterns: "Follow the zod validation pattern in src/middleware/validate.ts",
    related_tests: ["tests/controllers/userController.test.ts"],
    verification_steps: "Run npm test and verify 400 is returned on invalid input",
    security_considerations: "Always validate before processing",
    blast_radius_justification: "Only affects user controller validation, no DB schema changes",
  }),
  WatsonxError: class WatsonxError extends Error {
    constructor(msg: string) { super(msg); this.name = "WatsonxError"; }
  },
}));

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const REPO_ID = "route-test-repo-c01";
const SESSION_ID = "route-test-sess-c01";
const SESSION_NO_TASK = "route-test-sess-c02";
const DIGEST_JSON = JSON.stringify({
  text: "REPOSITORY: https://github.com/test/c\nLanguage: TypeScript",
  importantFiles: [],
  charCount: 50,
});
const NOW = Math.floor(Date.now() / 1000);

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  process.env["DB_PATH"] = ":memory:";
  closeDb();
  getDb(":memory:");

  upsertRepository({
    id: REPO_ID,
    github_url: "https://github.com/test/c",
    owner: "test",
    name: "c",
    default_branch: "main",
    description: null,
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
    mentor_state: "CONTRIBUTE",
    overall_status: "CONTRIBUTION_READY",
  });

  // Pre-seed a task for the GET /task test
  insertContributionTask({
    session_id: SESSION_ID,
    title: "Pre-seeded: Add validation",
    description: "Validate userController.ts",
    difficulty: "beginner",
    relevant_files: JSON.stringify(["src/controllers/userController.ts"]),
    related_patterns: "Use zod",
    related_tests: JSON.stringify(["tests/controllers/userController.test.ts"]),
    verification_steps: "npm test",
    security_considerations: "Validate all inputs",
    blast_radius_justification: "Only affects userController",
    secure_check_result: null,
    created_at: NOW,
  });

  // Session with no task (for 404 test)
  createSession({
    id: SESSION_NO_TASK,
    repository_id: REPO_ID,
    created_at: NOW,
    updated_at: NOW,
    mentor_state: "CONTRIBUTE",
    overall_status: "CONTRIBUTION_READY",
  });

  const contributionRouter = (await import("../../../server/routes/contribution.js")).default;

  const app = express();
  app.use(cors());
  app.use(express.json());
  app.use("/api/contribution", contributionRouter);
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

// ─── POST /api/contribution/:sessionId/generate ───────────────────────────────

describe("POST /api/contribution/:sessionId/generate", () => {
  it("returns 200 with a contribution task", async () => {
    const res = await fetch(`${baseUrl}/api/contribution/${SESSION_ID}/generate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: {
        task: {
          title: string;
          relevant_files: string[];
          blast_radius_justification: string;
        };
        overallScore: number;
      };
      error: null;
    };
    expect(body.error).toBeNull();
    expect(typeof body.data.task.title).toBe("string");
    expect(body.data.task.title.length).toBeGreaterThan(0);
    expect(Array.isArray(body.data.task.relevant_files)).toBe(true);
    expect(typeof body.data.overallScore).toBe("number");
  });

  it("returns 404 for unknown sessionId", async () => {
    const res = await fetch(`${baseUrl}/api/contribution/no-session/generate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(404);
  });
});

// ─── GET /api/contribution/:sessionId/task ────────────────────────────────────

describe("GET /api/contribution/:sessionId/task", () => {
  it("returns 200 with the existing task", async () => {
    const res = await fetch(`${baseUrl}/api/contribution/${SESSION_ID}/task`);
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: { task: { title: string } };
      error: null;
    };
    expect(body.error).toBeNull();
    expect(typeof body.data.task.title).toBe("string");
  });

  it("returns 404 when no task has been generated yet", async () => {
    const res = await fetch(`${baseUrl}/api/contribution/${SESSION_NO_TASK}/task`);
    expect(res.status).toBe(404);
    const body = await res.json() as { error: string };
    expect(body.error).toMatch(/no contribution task/i);
  });

  it("returns 404 for unknown sessionId", async () => {
    const res = await fetch(`${baseUrl}/api/contribution/no-session/task`);
    expect(res.status).toBe(404);
  });
});
