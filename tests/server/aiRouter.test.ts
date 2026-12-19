import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderError } from "../../server/services/aiTypes.js";

const { mockNvidiaChat, mockGeminiChat } = vi.hoisted(() => ({
  mockNvidiaChat: vi.fn(),
  mockGeminiChat: vi.fn(),
}));

vi.mock("../../server/services/nvidiaService.js", () => ({
  nvidiaChat: mockNvidiaChat,
}));

vi.mock("../../server/services/geminiService.js", () => ({
  geminiChat: mockGeminiChat,
  GeminiError: class GeminiError extends Error {
    statusCode: number | undefined;
    isRetryable: boolean;
    constructor(message: string, statusCode?: number, isRetryable = false) {
      super(message);
      this.name = "GeminiError";
      this.statusCode = statusCode;
      this.isRetryable = isRetryable;
    }
  },
}));

import { chat, clearAiRouterState } from "../../server/services/aiRouter.js";

const messages = [{ role: "user" as const, content: "Explain routing." }];

beforeEach(() => {
  clearAiRouterState();
  mockNvidiaChat.mockReset();
  mockGeminiChat.mockReset();
  process.env["AI_PROVIDER"] = "nvidia";
  process.env["AI_FALLBACK_ENABLED"] = "true";
  process.env["GEMINI_API_KEY"] = "test-gemini-key";
});

afterEach(() => {
  delete process.env["AI_PROVIDER"];
  delete process.env["AI_FALLBACK_ENABLED"];
  delete process.env["GEMINI_API_KEY"];
});

describe("aiRouter", () => {
  it("returns NVIDIA output without calling Gemini", async () => {
    mockNvidiaChat.mockResolvedValue({ answer: "nvidia" });

    await expect(chat(messages)).resolves.toEqual({ answer: "nvidia" });
    expect(mockNvidiaChat).toHaveBeenCalledTimes(1);
    expect(mockGeminiChat).not.toHaveBeenCalled();
  });

  it.each([429, 503, 504])("falls back to Gemini for NVIDIA HTTP %s", async (statusCode) => {
    mockNvidiaChat.mockRejectedValue(new ProviderError("temporary", "nvidia", "transient", statusCode, true));
    mockGeminiChat.mockResolvedValue({ answer: "gemini" });

    await expect(chat(messages)).resolves.toEqual({ answer: "gemini" });
    expect(mockNvidiaChat).toHaveBeenCalledTimes(1);
    expect(mockGeminiChat).toHaveBeenCalledTimes(1);
  });

  it("falls back to Gemini when NVIDIA returns empty content", async () => {
    mockNvidiaChat.mockRejectedValue(new ProviderError("NVIDIA returned no user-facing content.", "nvidia", "invalid_response"));
    mockGeminiChat.mockResolvedValue({ answer: "gemini" });

    await expect(chat(messages)).resolves.toEqual({ answer: "gemini" });
    expect(mockNvidiaChat).toHaveBeenCalledTimes(1);
    expect(mockGeminiChat).toHaveBeenCalledTimes(1);
  });

  it("does not fall back for NVIDIA authentication failures", async () => {
    mockNvidiaChat.mockRejectedValue(new ProviderError("invalid key", "nvidia", "authentication", 401));

    await expect(chat(messages)).rejects.toMatchObject({ statusCode: 401 });
    expect(mockGeminiChat).not.toHaveBeenCalled();
  });

  it("returns a structured error when both providers fail", async () => {
    mockNvidiaChat.mockRejectedValue(new ProviderError("temporary", "nvidia", "transient", 503, true));
    mockGeminiChat.mockRejectedValue(new Error("Gemini unavailable"));

    await expect(chat(messages)).rejects.toMatchObject({
      provider: "ai-router",
      statusCode: 503,
      kind: "transient",
    });
  });

  it("deduplicates identical simultaneous requests", async () => {
    mockNvidiaChat.mockResolvedValue({ answer: "one request" });

    const first = chat(messages);
    const second = chat(messages);

    await expect(Promise.all([first, second])).resolves.toEqual([
      { answer: "one request" },
      { answer: "one request" },
    ]);
    expect(mockNvidiaChat).toHaveBeenCalledTimes(1);
  });
});
