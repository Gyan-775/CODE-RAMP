/**
 * Route tests for POST /api/repo/analyze and related GET routes.
 * All external calls (GitHub, watsonx) are mocked.
 * The DB uses :memory: via DB_PATH env override.
 */

import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import express from "express";
import type { Server } from "http";
import type { AddressInfo } from "net";
import { errorHandler } from "../../../server/middleware/errorHandler.js";
import { createCorsMiddleware } from "../../../server/middleware/cors.js";
import { getDb, closeDb } from "../../../server/db/database.js";

// ─── Mocks (must be before route import) ─────────────────────────────────────

vi.mock("../../../server/services/githubService.js", () => ({
  parseGitHubUrl: vi.fn().mockReturnValue({ owner: "test-owner", repo: "test-repo" }),
  fetchRepoData: vi.fn().mockImplementation(() => {
    return Promise.resolve({
      github_url: "https://github.com/test-owner/test-repo",
      owner: "test-owner",
      name: "test-repo",
      default_branch: "main",
      description: "Test repo",
      language: "TypeScript",
      stars: 42,
      forks: 3,
      topics: [],
      tree: [
        { path: "src/index.ts", type: "blob" },
        { path: "package.json", type: "blob" },
      ],
      readme: "# Test Repo\nA test repository.",
      configFiles: [{ path: "package.json", content: '{"name":"test-repo"}' }],
      isDemo: false,
    });
  }),
}));

vi.mock("../../../server/services/aiProvider.js", () => ({
  chat: vi.fn().mockResolvedValue({
    summary: "Express + TypeScript API.",
    layers: ["API Layer — Express"],
    diagram: null,
    steps: ["npm install", "npm run dev"],
    prerequisites: ["Node.js 18+"],
    notes: null,
  }),
}));

vi.mock("../../../server/services/watsonxService.js", () => ({
  chat: vi.fn().mockResolvedValue({
    summary: "Express + TypeScript API.",
    layers: ["API Layer — Express"],
    diagram: null,
    steps: ["npm install", "npm run dev"],
    prerequisites: ["Node.js 18+"],
    notes: null,
  }),
  WatsonxError: class WatsonxError extends Error {
    constructor(msg: string) { super(msg); this.name = "WatsonxError"; }
  },
}));

// ─── App setup ────────────────────────────────────────────────────────────────

let server: Server;
let baseUrl: string;
let seededRepoId: string;

beforeAll(async () => {
  process.env["DB_PATH"] = ":memory:";
  closeDb();
  getDb(":memory:");

  const repoRouter = (await import("../../../server/routes/repo.js")).default;

  const app = express();
  app.use(createCorsMiddleware());
  app.use(express.json());
  app.use("/api/repo", repoRouter);
  app.use(errorHandler);

  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://localhost:${addr.port}`;

  // Seed a repo once for all GET tests
  const seedRes = await fetch(`${baseUrl}/api/repo/analyze`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: "https://github.com/test-owner/test-repo" }),
  });
  const seedBody = await seedRes.json() as { data: { repoId: string } | null; error: string | null };
  if (!seedBody.data) throw new Error(`Seed analyze failed: ${seedBody.error}`);
  seededRepoId = seedBody.data.repoId;
});

afterAll(() => {
  server.close();
  closeDb();
});

describe("production CORS for repository analysis", () => {
  const productionOrigin = "https://code-ramp-client.vercel.app";

  it("allows the production origin and required headers on preflight", async () => {
    const res = await fetch(`${baseUrl}/api/repo/analyze`, {
      method: "OPTIONS",
      headers: {
        Origin: productionOrigin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type,authorization",
      },
    });

    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(productionOrigin);
    expect(res.headers.get("access-control-allow-methods")).toContain("POST");
    const allowedHeaders = res.headers.get("access-control-allow-headers")?.toLowerCase();
    expect(allowedHeaders).toContain("content-type");
    expect(allowedHeaders).toContain("authorization");
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
  });

  it("passes an actual production-origin POST through to the analysis route", async () => {
    const res = await fetch(`${baseUrl}/api/repo/analyze`, {
      method: "POST",
      headers: {
        Origin: productionOrigin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ url: "https://github.com/test-owner/test-repo" }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(productionOrigin);
    const body = await res.json() as { data: { repoId: string }; error: null };
    expect(body.error).toBeNull();
    expect(body.data.repoId).toBeTruthy();
  });

  it("preserves the local Vite development origin", async () => {
    const res = await fetch(`${baseUrl}/api/repo/analyze`, {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:5173",
        "Access-Control-Request-Method": "POST",
      },
    });

    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
  });

  it("does not grant CORS to arbitrary origins", async () => {
    const res = await fetch(`${baseUrl}/api/repo/analyze`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://untrusted.example",
        "Access-Control-Request-Method": "POST",
      },
    });

    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("does not grant wildcard access when CORS_ORIGIN contains *", async () => {
    const previousOrigin = process.env["CORS_ORIGIN"];
    process.env["CORS_ORIGIN"] = "*";
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const corsOnlyApp = express();
    corsOnlyApp.use(createCorsMiddleware());
    const corsServer = corsOnlyApp.listen(0);

    try {
      const addr = corsServer.address() as AddressInfo;
      const res = await fetch(`http://localhost:${addr.port}/api/repo/analyze`, {
        method: "OPTIONS",
        headers: {
          Origin: "https://untrusted.example",
          "Access-Control-Request-Method": "POST",
        },
      });

      expect(res.headers.get("access-control-allow-origin")).toBeNull();
    } finally {
      await new Promise<void>((resolve) => corsServer.close(() => resolve()));
      warning.mockRestore();
      if (previousOrigin === undefined) delete process.env["CORS_ORIGIN"];
      else process.env["CORS_ORIGIN"] = previousOrigin;
    }
  });
});

// ─── POST /api/repo/analyze ────────────────────────────────────────────────────

describe("POST /api/repo/analyze", () => {
  it("returns 400 when url is missing and demo is not set", async () => {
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

  it("returns 200 with repoId and sessionId on valid URL", async () => {
    const res = await fetch(`${baseUrl}/api/repo/analyze`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: "https://github.com/test-owner/test-repo" }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { data: { repoId: string; sessionId: string }; error: null };
    expect(body.error).toBeNull();
    expect(typeof body.data.repoId).toBe("string");
    expect(body.data.repoId.length).toBeGreaterThan(0);
    expect(typeof body.data.sessionId).toBe("string");
    expect(body.data.sessionId.length).toBeGreaterThan(0);
  });

  it("reuses the repository row when the same URL is analyzed again", async () => {
    const first = await fetch(`${baseUrl}/api/repo/analyze`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: "https://github.com/test-owner/test-repo" }),
    });
    const firstBody = await first.json() as { data: { repoId: string } };

    const second = await fetch(`${baseUrl}/api/repo/analyze`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: "https://github.com/test-owner/test-repo" }),
    });
    const secondBody = await second.json() as { data: { repoId: string } };

    expect(second.status).toBe(200);
    expect(secondBody.data.repoId).toBe(firstBody.data.repoId);
  });

  it("returns demo fields when demo=true", async () => {
    const res = await fetch(`${baseUrl}/api/repo/analyze`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ demo: true }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { isDemo: boolean }; error: null };
    expect(body.data.isDemo).toBe(true);
  });

  it("response includes architecture, setup, and importantFiles", async () => {
    const res = await fetch(`${baseUrl}/api/repo/analyze`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: "https://github.com/test-owner/test-repo" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as {
      data: {
        architecture: unknown;
        setup: unknown;
        importantFiles: unknown[];
        securityFindings: unknown[];
      };
    };
    expect(body.data.architecture).toBeDefined();
    expect(body.data.setup).toBeDefined();
    expect(Array.isArray(body.data.importantFiles)).toBe(true);
    expect(Array.isArray(body.data.securityFindings)).toBe(true);
  });
});

// ─── GET /api/repo/:repoId ─────────────────────────────────────────────────────

describe("GET /api/repo/:repoId", () => {
  it("returns 200 with repo data for a known repoId", async () => {
    const res = await fetch(`${baseUrl}/api/repo/${seededRepoId}`);
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { id: string }; error: null };
    expect(body.error).toBeNull();
    expect(body.data.id).toBe(seededRepoId);
  });

  it("returns 404 for an unknown repoId", async () => {
    const res = await fetch(`${baseUrl}/api/repo/nonexistent-id`);
    expect(res.status).toBe(404);
    const body = await res.json() as { data: null; error: string };
    expect(body.data).toBeNull();
    expect(body.error).toMatch(/not found/i);
  });
});

// ─── GET /api/repo/:repoId/important-files ─────────────────────────────────────

describe("GET /api/repo/:repoId/important-files", () => {
  it("returns importantFiles array for a known repoId", async () => {
    const res = await fetch(`${baseUrl}/api/repo/${seededRepoId}/important-files`);
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { importantFiles: unknown[] }; error: null };
    expect(body.error).toBeNull();
    expect(Array.isArray(body.data.importantFiles)).toBe(true);
  });

  it("returns 404 for an unknown repoId", async () => {
    const res = await fetch(`${baseUrl}/api/repo/no-such-repo/important-files`);
    expect(res.status).toBe(404);
  });
});
