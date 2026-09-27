/**
 * Route tests for the readiness route:
 *   GET /api/readiness/:sessionId/report
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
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
  upsertKnowledgeConcept,
} from "../../../server/db/database.js";
import { ALL_CONCEPT_KEYS } from "../../../server/services/knowledgeService.js";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const REPO_ID = "route-test-repo-rd01";
const SESSION_READY = "route-test-sess-rd01";   // will have high scores → CONTRIBUTION_READY
const SESSION_LEARNING = "route-test-sess-rd02"; // no assessed concepts → LEARNING
const NOW = Math.floor(Date.now() / 1000);

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  process.env["DB_PATH"] = ":memory:";
  closeDb();
  getDb(":memory:");

  upsertRepository({
    id: REPO_ID,
    github_url: "https://github.com/test/rd",
    owner: "test",
    name: "rd",
    default_branch: "main",
    description: null,
    language: "TypeScript",
    stars: 0,
    digest: null,
    analyzed_at: NOW,
    is_demo: 0,
  });

  // Session with all concepts at 85 → CONTRIBUTION_READY
  createSession({
    id: SESSION_READY,
    repository_id: REPO_ID,
    created_at: NOW,
    updated_at: NOW,
    mentor_state: "CONTRIBUTE",
    overall_status: "LEARNING",
  });
  for (const key of ALL_CONCEPT_KEYS) {
    upsertKnowledgeConcept({
      session_id: SESSION_READY,
      concept_key: key,
      baseline_score: 85,
      current_score: 85,
      status: "understood",
      last_assessed_at: NOW,
    });
  }

  // Session with no assessed concepts → LEARNING
  createSession({
    id: SESSION_LEARNING,
    repository_id: REPO_ID,
    created_at: NOW,
    updated_at: NOW,
    mentor_state: "LEARN",
    overall_status: "LEARNING",
  });

  const readinessRouter = (await import("../../../server/routes/readiness.js")).default;

  const app = express();
  app.use(cors());
  app.use(express.json());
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
});

// ─── GET /api/readiness/:sessionId/report ─────────────────────────────────────

describe("GET /api/readiness/:sessionId/report", () => {
  it("returns 200 with CONTRIBUTION_READY state for high-score session", async () => {
    const res = await fetch(`${baseUrl}/api/readiness/${SESSION_READY}/report`);
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: {
        state: string;
        overallScore: number;
        conceptScores: Record<string, number>;
        gapsResolved: string[];
        gapsRemaining: string[];
        reason: string;
      };
      error: null;
    };
    expect(body.error).toBeNull();
    expect(body.data.state).toBe("CONTRIBUTION_READY");
    expect(body.data.overallScore).toBe(85);
    expect(typeof body.data.reason).toBe("string");
    expect(Array.isArray(body.data.gapsResolved)).toBe(true);
    expect(Array.isArray(body.data.gapsRemaining)).toBe(true);
  });

  it("returns 200 with LEARNING state for unassessed session", async () => {
    const res = await fetch(`${baseUrl}/api/readiness/${SESSION_LEARNING}/report`);
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: { state: string; overallScore: number };
      error: null;
    };
    expect(body.error).toBeNull();
    expect(body.data.state).toBe("LEARNING");
    expect(body.data.overallScore).toBe(0);
  });

  it("returns 404 for unknown sessionId", async () => {
    const res = await fetch(`${baseUrl}/api/readiness/no-session/report`);
    expect(res.status).toBe(404);
    const body = await res.json() as { data: null; error: string };
    expect(body.data).toBeNull();
    expect(body.error).toMatch(/session not found/i);
  });

  it("response always uses { data, error } envelope", async () => {
    const res = await fetch(`${baseUrl}/api/readiness/${SESSION_READY}/report`);
    const body = await res.json() as { data: unknown; error: unknown };
    expect("data" in body).toBe(true);
    expect("error" in body).toBe(true);
  });

  it("conceptScores includes all 10 tracked concepts", async () => {
    const res = await fetch(`${baseUrl}/api/readiness/${SESSION_READY}/report`);
    const body = await res.json() as {
      data: { conceptScores: Record<string, number | null> };
    };
    for (const key of ALL_CONCEPT_KEYS) {
      expect(Object.prototype.hasOwnProperty.call(body.data.conceptScores, key)).toBe(true);
    }
  });
});
