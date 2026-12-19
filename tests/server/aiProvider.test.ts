/**
 * tests/server/aiProvider.test.ts
 *
 * Tests for the AI provider abstraction.
 *
 * Covers:
 *   - AI_PROVIDER=gemini routes to geminiChat
 *   - AI_PROVIDER=watsonx routes to watsonxChat
 *   - default (no AI_PROVIDER set) routes to the configured key's provider
 *   - unknown AI_PROVIDER → throws Error
 *   - mentor service uses the Gemini provider when AI_PROVIDER=gemini
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ─────────────────────────────────────────────────────────────────────────────
// Mock both provider modules
// ─────────────────────────────────────────────────────────────────────────────

const mockGeminiChat = vi.fn().mockResolvedValue({ answer: "gemini-response" });
const mockWatsonxChat = vi.fn().mockResolvedValue({ answer: "watsonx-response" });
const mockNvidiaChat = vi.fn().mockResolvedValue({ answer: "nvidia-response" });

vi.mock("../../server/services/geminiService.js", () => ({
  geminiChat: mockGeminiChat,
  GeminiError: class GeminiError extends Error {
    constructor(msg: string) { super(msg); this.name = "GeminiError"; }
  },
  clearGeminiClient: vi.fn(),
}));

vi.mock("../../server/services/nvidiaService.js", () => ({
  nvidiaChat: mockNvidiaChat,
}));

vi.mock("../../server/services/watsonxService.js", () => ({
  chat: mockWatsonxChat,
  WatsonxError: class WatsonxError extends Error {
    constructor(msg: string) { super(msg); this.name = "WatsonxError"; }
  },
  clearTokenCache: vi.fn(),
  injectTokenCache: vi.fn(),
  fetchIAMToken: vi.fn(),
}));

import type { ChatMessage } from "../../server/services/watsonxService.js";

const TEST_MESSAGES: ChatMessage[] = [
  { role: "user", content: "What does the auth middleware do?" },
];

beforeEach(() => {
  mockGeminiChat.mockClear();
  mockWatsonxChat.mockClear();
  mockNvidiaChat.mockClear();
});

afterEach(() => {
  delete process.env["AI_PROVIDER"];
  delete process.env["GEMINI_API_KEY"];
});

// ─────────────────────────────────────────────────────────────────────────────
// Provider routing tests
// ─────────────────────────────────────────────────────────────────────────────

describe("aiProvider.chat — provider routing", () => {
  it("routes to geminiChat when AI_PROVIDER=gemini", async () => {
    process.env["AI_PROVIDER"] = "gemini";
    const { chat } = await import("../../server/services/aiProvider.js");

    await chat(TEST_MESSAGES);
    expect(mockGeminiChat).toHaveBeenCalledTimes(1);
    expect(mockWatsonxChat).not.toHaveBeenCalled();
  });

  it("routes to watsonxChat when AI_PROVIDER=watsonx", async () => {
    process.env["AI_PROVIDER"] = "watsonx";
    const { chat } = await import("../../server/services/aiProvider.js");

    await chat(TEST_MESSAGES);
    expect(mockWatsonxChat).toHaveBeenCalledTimes(1);
    expect(mockGeminiChat).not.toHaveBeenCalled();
  });

  it("defaults to NVIDIA when AI_PROVIDER is not set", async () => {
    delete process.env["AI_PROVIDER"];
    const { chat } = await import("../../server/services/aiProvider.js");

    await chat(TEST_MESSAGES);
    expect(mockNvidiaChat).toHaveBeenCalledTimes(1);
  });

  it("routes FreeLLMAPI to the OpenAI-compatible provider adapter", async () => {
    process.env["AI_PROVIDER"] = "freellmapi";
    const { chat } = await import("../../server/services/aiProvider.js");

    await chat(TEST_MESSAGES);
    expect(mockNvidiaChat).toHaveBeenCalledTimes(1);
    expect(mockGeminiChat).not.toHaveBeenCalled();
  });

  it("throws when AI_PROVIDER is an unknown value", async () => {
    process.env["AI_PROVIDER"] = "openai";
    const { chat } = await import("../../server/services/aiProvider.js");

    await expect(chat(TEST_MESSAGES)).rejects.toThrow(/unknown ai_provider/i);
  });

  it("passes messages through to the provider unchanged", async () => {
    process.env["AI_PROVIDER"] = "gemini";
    const { chat } = await import("../../server/services/aiProvider.js");

    await chat(TEST_MESSAGES);
    expect(mockGeminiChat).toHaveBeenCalledWith(TEST_MESSAGES, { timeoutMs: 30000 });
  });

  it("passes opts through to the provider", async () => {
    process.env["AI_PROVIDER"] = "gemini";
    const { chat } = await import("../../server/services/aiProvider.js");

    await chat(TEST_MESSAGES, { maxNewTokens: 512 });
    expect(mockGeminiChat).toHaveBeenCalledWith(TEST_MESSAGES, { maxNewTokens: 512, timeoutMs: 30000 });
  });

  it("returns the provider response as-is", async () => {
    process.env["AI_PROVIDER"] = "gemini";
    mockGeminiChat.mockResolvedValueOnce({ answer: "repo-grounded answer", evidence: [] });
    const { chat } = await import("../../server/services/aiProvider.js");

    const result = await chat<{ answer: string }>(TEST_MESSAGES);
    expect(result.answer).toBe("repo-grounded answer");
  });
});
