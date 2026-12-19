import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import {
  closeDb,
  createSession,
  getDb,
  getSession,
  upsertRepository,
} from "../../../server/db/database.js";
import { errorHandler } from "../../../server/middleware/errorHandler.js";

const REPO_ID = "session-route-repo";
const SESSION_ID = "session-route-session";

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  process.env["DB_PATH"] = ":memory:";
  closeDb();
  getDb(":memory:");
  upsertRepository({
    id: REPO_ID,
    github_url: "https://github.com/test/session-route",
    owner: "test",
    name: "session-route",
    default_branch: "main",
    description: null,
    language: "TypeScript",
    stars: 0,
    digest: null,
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

  const sessionRouter = (await import("../../../server/routes/session.js")).default;
  const app = express();
  app.use(express.json());
  app.use("/api/session", sessionRouter);
  app.use(errorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  closeDb();
});

describe("session routes", () => {
  it("rejects unknown mentor states", async () => {
    const response = await fetch(`${baseUrl}/api/session/${SESSION_ID}/state`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mentorState: "ADMIN" }),
    });
    expect(response.status).toBe(400);
    expect(getSession(SESSION_ID)?.mentor_state).toBe("LEARN");
  });

  it("rejects unknown overall statuses", async () => {
    const response = await fetch(`${baseUrl}/api/session/${SESSION_ID}/state`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ overallStatus: "READY" }),
    });
    expect(response.status).toBe(400);
    expect(getSession(SESSION_ID)?.overall_status).toBe("LEARNING");
  });

  it("accepts valid state transitions", async () => {
    const response = await fetch(`${baseUrl}/api/session/${SESSION_ID}/state`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mentorState: "CHECK", overallStatus: "NEEDS_PRACTICE" }),
    });
    expect(response.status).toBe(200);
    expect(getSession(SESSION_ID)?.mentor_state).toBe("CHECK");
    expect(getSession(SESSION_ID)?.overall_status).toBe("NEEDS_PRACTICE");
  });
});
