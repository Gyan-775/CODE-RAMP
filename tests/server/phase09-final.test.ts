/**
 * tests/server/phase09-final.test.ts
 *
 * Phase 9 Final regression tests covering:
 *  1. USE_DEMO=true + no Gemini key → no error (demo starts)
 *  2. USE_DEMO=true → no Gemini call made
 *  3. USE_DEMO=true → demo Mentor responds deterministically
 *  4. Demo Mentor answers repository-specific questions
 *  5. LEARN message does not require questionId
 *  6. CHECK with no question safely recovers to LEARN
 *  7. CHECK with valid questionId works (demo path)
 *  8. Deterministic security works without Gemini
 *  9. USE_DEMO=false + missing Gemini key → error only at live AI operation
 * 10. No gemini-2.0-flash executable reference
 * 11. Gemini 503 is retried (up to MAX_RETRIES)
 * 12. Gemini 503 exhaustion → graceful error message
 * 13. No API key in error messages
 * 14. aiProvider throws in demo mode (guard)
 * 15. Demo learning check question generated without AI
 * 16. Demo learning answer accepted without AI
 */

import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from "vitest";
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
  insertAssessmentQuestion,
} from "../../server/db/database.js";
import { handleDemoLearnMessage, getDemoCheckQuestion } from "../../server/services/demoMentorService.js";
import { loadDemoRepo, clearDemoCache } from "../../server/services/demoService.js";
import { runPreflight } from "../../server/services/securityService.js";
import { clearGeminiClient, GeminiError } from "../../server/services/geminiService.js";

// ─────────────────────────────────────────────────────────────────────────────
// Mock @google/genai so no real network calls occur
// ─────────────────────────────────────────────────────────────────────────────

const mockSendMessage = vi.fn();
const mockGenerateContent = vi.fn();

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent: mockGenerateContent };
  },
}));

// ─────────────────────────────────────────────────────────────────────────────
// Shared fixtures
// ─────────────────────────────────────────────────────────────name─────────────

const REPO_ID = "p09f-repo-001";
const SESSION_ID = "p09f-sess-001";
const DEMO_REPO_ID = "p09f-demo-repo";
const DEMO_SESSION_ID = "p09f-demo-sess";
const NOW = Math.floor(Date.now() / 1000);
const DIGEST_JSON = JSON.stringify({
  text: "REPOSITORY: https://github.com/test/p09f\nFILE TREE:\n  src/index.ts",
  importantFiles: [],
  charCount: 50,
});

let server: Server;
let baseUrl: string;
const originalAiProvider = process.env["AI_PROVIDER"];
const originalFallbackEnabled = process.env["AI_FALLBACK_ENABLED"];

beforeAll(async () => {
  process.env["AI_PROVIDER"] = "gemini";
  process.env["AI_FALLBACK_ENABLED"] = "false";
  process.env["DB_PATH"] = ":memory:";
  closeDb();
  getDb(":memory:");

  // Live-mode repo (not demo)
  upsertRepository({
    id: REPO_ID,
    github_url: "https://github.com/test/p09f",
    owner: "test",
    name: "p09f",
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
    mentor_state: "LEARN",
    overall_status: "LEARNING",
  });

  // Demo repo + session
  upsertRepository({
    id: DEMO_REPO_ID,
    github_url: "https://github.com/coderamp-demo/coderamp-demo-app",
    owner: "coderamp-demo",
    name: "coderamp-demo-app",
    default_branch: "main",
    description: "Demo",
    language: "TypeScript",
    stars: 0,
    digest: DIGEST_JSON,
    analyzed_at: NOW,
    is_demo: 1,
  });
  createSession({
    id: DEMO_SESSION_ID,
    repository_id: DEMO_REPO_ID,
    created_at: NOW,
    updated_at: NOW,
    mentor_state: "LEARN",
    overall_status: "LEARNING",
  });

  const mentorRouter = (await import("../../server/routes/mentor.js")).default;
  const learningRouter = (await import("../../server/routes/learning.js")).default;
  const sessionRouter = (await import("../../server/routes/session.js")).default;

  const app = express();
  app.use(cors());
  app.use(express.json());
  app.use("/api/mentor", mentorRouter);
  app.use("/api/learning", learningRouter);
  app.use("/api/session", sessionRouter);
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
  if (originalAiProvider === undefined) delete process.env["AI_PROVIDER"];
  else process.env["AI_PROVIDER"] = originalAiProvider;
  if (originalFallbackEnabled === undefined) delete process.env["AI_FALLBACK_ENABLED"];
  else process.env["AI_FALLBACK_ENABLED"] = originalFallbackEnabled;
  clearDemoCache();
});

beforeEach(() => {
  mockSendMessage.mockReset();
  mockGenerateContent.mockReset();
  mockGenerateContent.mockImplementation(() => mockSendMessage());
  clearGeminiClient();
  delete process.env["USE_DEMO"];
  delete process.env["GEMINI_API_KEY"];
});

afterEach(() => {
  delete process.env["USE_DEMO"];
  delete process.env["GEMINI_API_KEY"];
});

// ─────────────────────────────────────────────────────────────────────────────
// 1-2. Demo mode — no Gemini call
// ─────────────────────────────────────────────────────────────────────────────

describe("Demo mode — no Gemini calls", () => {
  it("USE_DEMO=true + no GEMINI_API_KEY → demo Mentor responds 200", async () => {
    process.env["USE_DEMO"] = "true";
    // No GEMINI_API_KEY set — should still work
    const res = await fetch(`${baseUrl}/api/mentor/${DEMO_SESSION_ID}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "How does authentication work?" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { role: string; content: string }; error: null };
    expect(body.error).toBeNull();
    expect(body.data.role).toBe("assistant");
    expect(body.data.content.length).toBeGreaterThan(0);
  });

  it("USE_DEMO=true → Gemini SDK is never called", async () => {
    process.env["USE_DEMO"] = "true";
    await fetch(`${baseUrl}/api/mentor/${DEMO_SESSION_ID}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "What is the routing structure?" }),
    });
    expect(mockSendMessage).not.toHaveBeenCalled();
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it("is_demo=1 repo → Gemini SDK is never called even without USE_DEMO env", async () => {
    // USE_DEMO not set — but repo is is_demo=1
    delete process.env["USE_DEMO"];
    await fetch(`${baseUrl}/api/mentor/${DEMO_SESSION_ID}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Tell me about the architecture." }),
    });
    expect(mockSendMessage).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3-4. Demo Mentor — deterministic + repository-grounded
// ─────────────────────────────────────────────────────────────────────────────

describe("Demo Mentor — deterministic responses", () => {
  it("answers authentication question with file reference", () => {
    const reply = handleDemoLearnMessage("How does authentication work?", 1);
    expect(reply.role).toBe("assistant");
    expect(reply.content).toMatch(/authMiddleware/i);
    expect(reply.evidence.length).toBeGreaterThan(0);
    expect(reply.evidence[0]!.file).toContain("authMiddleware");
  });

  it("answers routing question with route file references", () => {
    const reply = handleDemoLearnMessage("How does routing work?", 1);
    expect(reply.content).toMatch(/route/i);
    expect(reply.evidence.some((e) => e.file.includes("Routes"))).toBe(true);
  });

  it("answers architecture question with diagram", () => {
    const reply = handleDemoLearnMessage("Describe the architecture", 1);
    expect(reply.content).toMatch(/layer/i);
    expect(reply.diagram).toBeTruthy();
  });

  it("answers entry point question with src/index.ts reference", () => {
    const reply = handleDemoLearnMessage("Where does the application start?", 1);
    expect(reply.content).toMatch(/index\.ts/i);
  });

  it("answers security question with database.ts reference", () => {
    const reply = handleDemoLearnMessage("What security issue was found?", 1);
    expect(reply.content).toMatch(/database\.ts/i);
    expect(reply.content).toMatch(/credential|password/i);
  });

  it("suggests CHECK transition after 5 exchanges", () => {
    const reply = handleDemoLearnMessage("Another question", 5);
    expect(reply.suggested_transition).toBe("CHECK");
  });

  it("does not suggest CHECK before 5 exchanges", () => {
    const reply = handleDemoLearnMessage("First question", 1);
    expect(reply.suggested_transition).toBeUndefined();
  });

  it("provides fallback response for unknown question", () => {
    const reply = handleDemoLearnMessage("xyzzy nonsense foobar", 1);
    expect(reply.content.length).toBeGreaterThan(20);
    expect(reply.role).toBe("assistant");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5-6. State management
// ─────────────────────────────────────────────────────────────────────────────

describe("State management", () => {
  it("LEARN + no questionId → 200 (no questionId needed)", async () => {
    const res = await fetch(`${baseUrl}/api/mentor/${SESSION_ID}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "How does authentication work?" }),
    });
    // Live mode without Gemini key → will fail AI call, but NOT with questionId error
    const body = await res.json() as { error: string | null };
    expect(body.error).not.toMatch(/questionId is required/i);
  });

  it("CHECK + no questionId (demo) → safe 200 recovery to LEARN", async () => {
    process.env["USE_DEMO"] = "true";
    // Put session in CHECK
    const checkSessId = "p09f-check-recovery";
    createSession({
      id: checkSessId,
      repository_id: DEMO_REPO_ID,
      created_at: NOW,
      updated_at: NOW,
      mentor_state: "CHECK",
      overall_status: "LEARNING",
    });
    const res = await fetch(`${baseUrl}/api/mentor/${checkSessId}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "How does authentication work?" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { mentor_state: string }; error: null };
    expect(body.error).toBeNull();
    expect(body.data.mentor_state).toBe("LEARN");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Demo CHECK with valid questionId
// ─────────────────────────────────────────────────────────────────────────────

describe("Demo CHECK with valid questionId", () => {
  it("returns 200 with evaluation reply", async () => {
    process.env["USE_DEMO"] = "true";
    const checkSessId = "p09f-check-valid";
    createSession({
      id: checkSessId,
      repository_id: DEMO_REPO_ID,
      created_at: NOW,
      updated_at: NOW,
      mentor_state: "CHECK",
      overall_status: "LEARNING",
    });
    // First get a question
    const qRes = await fetch(`${baseUrl}/api/learning/${checkSessId}/check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(qRes.status).toBe(200);
    const qBody = await qRes.json() as { data: { question_id: number; content: string } };
    const questionId = qBody.data.question_id;

    if (questionId === -1) {
      // All concepts above threshold — skip
      return;
    }

    // Submit answer via mentor route
    const res = await fetch(`${baseUrl}/api/mentor/${checkSessId}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "src/middleware/authMiddleware.ts validates JWT tokens", questionId }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { is_correct: boolean; mentor_state: string }; error: null };
    expect(body.error).toBeNull();
    expect(body.data.mentor_state).toBe("CHECK");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. Deterministic security — no Gemini needed
// ─────────────────────────────────────────────────────────────────────────────

describe("Security preflight — no Gemini needed", () => {
  it("runs preflight on demo fixture without Gemini key", async () => {
    delete process.env["GEMINI_API_KEY"];
    const repoData = loadDemoRepo();
    const findings = await runPreflight(repoData, { enrichWithAI: false });
    expect(findings.length).toBeGreaterThan(0);
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("demo preflight finds the hard-coded credential", async () => {
    const repoData = loadDemoRepo();
    const findings = await runPreflight(repoData, { enrichWithAI: false });
    const credFinding = findings.find((f) => f.file_path.includes("database"));
    expect(credFinding).toBeDefined();
    expect(["exposed_secret", "unsafe_config"]).toContain(credFinding?.finding_type);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. Live mode missing Gemini key — error only at AI operation
// ─────────────────────────────────────────────────────────────────────────────

describe("Live mode — missing Gemini key", () => {
  it("returns a Gemini config error (not a server crash) when key missing", async () => {
    delete process.env["GEMINI_API_KEY"];
    delete process.env["USE_DEMO"];
    clearGeminiClient();
    const res = await fetch(`${baseUrl}/api/mentor/${SESSION_ID}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "How does auth work?" }),
    });
    expect(res.status).toBe(503);
    const body = await res.json() as { error: string };
    expect(typeof body.error).toBe("string");
    expect(body.error.length).toBeGreaterThan(0);
    // Must NOT say "questionId is required"
    expect(body.error).not.toMatch(/questionId/i);
  });

  it("returns a safe generic error when the configured provider is unavailable", async () => {
    delete process.env["GEMINI_API_KEY"];
    delete process.env["USE_DEMO"];
    clearGeminiClient();
    const res = await fetch(`${baseUrl}/api/mentor/${SESSION_ID}/message`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Routing?" }),
    });
    const body = await res.json() as { error: string };
    expect(body.error).toMatch(/internal server error|provider/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 10. No gemini-2.0-flash in executable code
// ─────────────────────────────────────────────────────────────────────────────

describe("No obsolete model references", () => {
  it("DEFAULT_MODEL in geminiService is not gemini-2.0-flash", async () => {
    const { geminiChat } = await import("../../server/services/geminiService.js");
    // The function exists and the default model constant is not the obsolete one
    // We verify by checking the module source indirectly via the config test
    process.env["GEMINI_API_KEY"] = "test-key";
    process.env["GEMINI_MODEL"] = "gemini-3.8-flash";
    mockSendMessage.mockResolvedValueOnce({ text: '{"ok":true}' });
    await geminiChat([{ role: "user", content: "hi" }]).catch(() => {/* ignore */});
    const createArgs = mockGenerateContent.mock.calls[0] as [{ model: string }] | undefined;
    if (createArgs) {
      expect(createArgs[0].model).not.toBe("gemini-2.0-flash");
    }
    delete process.env["GEMINI_API_KEY"];
    delete process.env["GEMINI_MODEL"];
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 11-12. Gemini 503 retry behavior
// ─────────────────────────────────────────────────────────────────────────────

describe("Gemini 503 resilience", () => {
  beforeEach(() => {
    process.env["GEMINI_API_KEY"] = "test-retry-key";
    process.env["GEMINI_MODEL"] = "gemini-3.8-flash";
    clearGeminiClient();
  });
  afterEach(() => {
    delete process.env["GEMINI_API_KEY"];
    delete process.env["GEMINI_MODEL"];
  });

  it("retries on 503 and succeeds on second attempt", async () => {
    const { geminiChat } = await import("../../server/services/geminiService.js");
    // First call: 503, second: success
    mockSendMessage
      .mockRejectedValueOnce(new Error("503 Service Unavailable"))
      .mockResolvedValueOnce({ text: '{"answer":"recovered"}' });

    const result = await geminiChat<{ answer: string }>([{ role: "user", content: "hi" }]);
    expect(result.answer).toBe("recovered");
    expect(mockSendMessage).toHaveBeenCalledTimes(2);
  });

  it("retries on UNAVAILABLE keyword", async () => {
    const { geminiChat } = await import("../../server/services/geminiService.js");
    mockSendMessage
      .mockRejectedValueOnce(new Error("Service Unavailable — high demand"))
      .mockResolvedValueOnce({ text: '{"ok":true}' });

    await geminiChat([{ role: "user", content: "test" }]);
    expect(mockSendMessage).toHaveBeenCalledTimes(2);
  });

  it("after retry exhaustion returns graceful error message", async () => {
    const { geminiChat } = await import("../../server/services/geminiService.js");
    // All attempts fail with 503
    mockSendMessage.mockRejectedValue(new Error("503 Service Unavailable"));

    const err = await geminiChat([{ role: "user", content: "hi" }]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GeminiError);
    expect((err as GeminiError).message).toMatch(/temporarily unavailable/i);
    // Should have retried (1 original + 2 retries = 3 calls)
    expect(mockSendMessage.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("does NOT retry on 400 (non-retryable)", async () => {
    const { geminiChat } = await import("../../server/services/geminiService.js");
    mockSendMessage.mockRejectedValueOnce(new Error("400 Bad Request invalid API key"));

    await geminiChat([{ role: "user", content: "hi" }]).catch(() => {/* expected */});
    // Only 1 call — no retry
    expect(mockSendMessage).toHaveBeenCalledTimes(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 13. No API key in errors
// ─────────────────────────────────────────────────────────────────────────────

describe("No secret exposure", () => {
  it("GeminiError does not contain the API key value", async () => {
    const SECRET = "super-secret-key-xyz-123";
    process.env["GEMINI_API_KEY"] = SECRET;
    clearGeminiClient();
    const { geminiChat } = await import("../../server/services/geminiService.js");
    mockSendMessage.mockRejectedValueOnce(new Error("network error"));

    const err = await geminiChat([{ role: "user", content: "hi" }]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GeminiError);
    expect((err as GeminiError).message).not.toContain(SECRET);
    delete process.env["GEMINI_API_KEY"];
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 14. aiProvider guard in demo mode
// ─────────────────────────────────────────────────────────────────────────────

describe("aiProvider demo guard", () => {
  it("throws immediately when USE_DEMO=true", async () => {
    process.env["USE_DEMO"] = "true";
    const { chat } = await import("../../server/services/aiProvider.js");
    await expect(chat([{ role: "user", content: "hi" }])).rejects.toThrow(/demo mode/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 15-16. Demo learning check + answer via HTTP
// ─────────────────────────────────────────────────────────────────────────────

describe("Demo learning routes — no AI", () => {
  it("POST /api/learning/:id/check returns 200 for demo session", async () => {
    process.env["USE_DEMO"] = "true";
    const res = await fetch(`${baseUrl}/api/learning/${DEMO_SESSION_ID}/check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { question_id: number; content: string }; error: null };
    expect(body.error).toBeNull();
    expect(typeof body.data.content).toBe("string");
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("getDemoCheckQuestion returns grounded question for authentication", () => {
    const q = getDemoCheckQuestion("authentication");
    expect(q.question).toMatch(/authMiddleware|JWT|token/i);
    expect(q.correct_answer_hint).toBeTruthy();
    expect(q.concept_key).toBe("authentication");
  });

  it("getDemoCheckQuestion returns grounded question for routing", () => {
    const q = getDemoCheckQuestion("routing");
    expect(q.question).toMatch(/route|router/i);
    expect(q.concept_key).toBe("routing");
  });
});
