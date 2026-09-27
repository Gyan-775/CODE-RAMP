import { describe, it, expect, beforeAll, afterAll } from "vitest";
import express from "express";
import cors from "cors";
import type { Server } from "http";
import type { AddressInfo } from "net";

// ─────────────────────────────────────────────────────────────────────────────
// Phase 1 scaffold smoke test
// Verifies that the Express health endpoint works correctly.
// ─────────────────────────────────────────────────────────────────────────────

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use(cors());
  app.use(express.json());
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve()); // port 0 = OS assigns free port
  });

  const addr = server.address() as AddressInfo;
  baseUrl = `http://localhost:${addr.port}`;
});

afterAll(() => {
  server.close();
});

describe("GET /api/health", () => {
  it("returns status ok", async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body).toEqual({ status: "ok" });
  });

  it("responds with JSON content-type", async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
  });
});
