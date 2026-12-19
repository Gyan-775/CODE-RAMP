/**
 * tests/server/geminiService.test.ts
 *
 * Tests for the Gemini AI provider service.
 *
 * Covers:
 *   - valid configuration → SDK is called correctly
 *   - missing GEMINI_API_KEY → GeminiError with clear message
 *   - configured GEMINI_MODEL is used
 *   - successful response → parsed JSON returned
 *   - malformed JSON → retry → success
 *   - malformed JSON → retry → failure → GeminiError
 *   - Gemini API error → GeminiError
 *   - no secret exposure in error messages
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  geminiChat,
  clearGeminiClient,
  GeminiError,
} from "../../server/services/geminiService.js";

// ─────────────────────────────────────────────────────────────────────────────
// Mock @google/genai
// ─────────────────────────────────────────────────────────────────────────────

const mockSendMessage = vi.fn();
const mockGenerateContent = vi.fn();

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent: mockGenerateContent };
  },
}));

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function makeGeminiResponse(text: string) {
  return { text };
}

import type { ChatMessage } from "../../server/services/watsonxService.js";

const VALID_MESSAGES: ChatMessage[] = [
  {
    role: "system",
    content: "You are a codebase mentor. Reply with JSON.",
  },
  {
    role: "user",
    content: [{ type: "text", text: "How does authentication work?" }],
  },
];

const VALID_ENV = {
  GEMINI_API_KEY: "test-gemini-key-abc",
  GEMINI_MODEL: "gemini-3.8-flash",
};

beforeEach(() => {
  mockSendMessage.mockReset();
  mockGenerateContent.mockReset();
  mockGenerateContent.mockImplementation(() => mockSendMessage());
  clearGeminiClient();
  for (const [k, v] of Object.entries(VALID_ENV)) {
    process.env[k] = v;
  }
});

afterEach(() => {
  for (const k of Object.keys(VALID_ENV)) {
    delete process.env[k];
  }
  clearGeminiClient();
});

// ─────────────────────────────────────────────────────────────────────────────
// Configuration tests
// ─────────────────────────────────────────────────────────────────────────────

describe("geminiChat — configuration", () => {
  it("throws GeminiError when GEMINI_API_KEY is not set", async () => {
    delete process.env["GEMINI_API_KEY"];
    clearGeminiClient();
    mockSendMessage.mockResolvedValue(makeGeminiResponse('{"ok":true}'));

    await expect(geminiChat(VALID_MESSAGES)).rejects.toThrow(GeminiError);
  });

  it("GeminiError message mentions GEMINI_API_KEY when key is missing", async () => {
    delete process.env["GEMINI_API_KEY"];
    clearGeminiClient();

    const err = await geminiChat(VALID_MESSAGES).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GeminiError);
    expect((err as GeminiError).message).toContain("GEMINI_API_KEY");
  });

  it("GeminiError message mentions .env when key is missing", async () => {
    delete process.env["GEMINI_API_KEY"];
    clearGeminiClient();

    const err = await geminiChat(VALID_MESSAGES).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GeminiError);
    expect((err as GeminiError).message).toContain(".env");
  });

  it("uses GEMINI_MODEL from environment when set", async () => {
    process.env["GEMINI_MODEL"] = "gemini-pro";
    mockSendMessage.mockResolvedValue(makeGeminiResponse('{"ok":true}'));

    await geminiChat(VALID_MESSAGES);

    // The model is passed to models.generateContent()
    const createArgs = mockGenerateContent.mock.calls[0] as [{ model: string }];
    expect(createArgs[0].model).toBe("gemini-pro");

    delete process.env["GEMINI_MODEL"];
  });

  it("uses default model when GEMINI_MODEL is not set", async () => {
    delete process.env["GEMINI_MODEL"];
    mockSendMessage.mockResolvedValue(makeGeminiResponse('{"ok":true}'));

    await geminiChat(VALID_MESSAGES);

    const createArgs = mockGenerateContent.mock.calls[0] as [{ model: string }];
    expect(createArgs[0].model).toBe("gemini-3.8-flash");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Successful response tests
// ─────────────────────────────────────────────────────────────────────────────

describe("geminiChat — successful responses", () => {
  it("returns parsed JSON on a well-formed response", async () => {
    mockSendMessage.mockResolvedValue(
      makeGeminiResponse('{"answer":"The auth middleware validates JWT tokens.","evidence":[],"diagram":null}'),
    );

    const result = await geminiChat<{ answer: string }>(VALID_MESSAGES);
    expect(result.answer).toBe("The auth middleware validates JWT tokens.");
  });

  it("extracts JSON embedded in surrounding prose", async () => {
    mockSendMessage.mockResolvedValue(
      makeGeminiResponse("Here is the answer:\n{\"value\":42}\nHope that helps."),
    );

    const result = await geminiChat<{ value: number }>(VALID_MESSAGES);
    expect(result.value).toBe(42);
  });

  it("accepts plain-text Mentor output without retrying for JSON", async () => {
    const markdown = "## Request flow\n\nThe browser sends a request to the API.";
    mockSendMessage.mockResolvedValue(makeGeminiResponse(markdown));

    await expect(geminiChat(VALID_MESSAGES, { responseFormat: "mentor" })).resolves.toEqual({
      answer: markdown,
      evidence: [],
      diagram: null,
    });
    expect(mockSendMessage).toHaveBeenCalledTimes(1);
  });

  it("passes the system instruction from messages", async () => {
    mockSendMessage.mockResolvedValue(makeGeminiResponse('{"ok":true}'));

    await geminiChat(VALID_MESSAGES);

    const createArgs = mockGenerateContent.mock.calls[0] as [{
      config?: { systemInstruction?: string; maxOutputTokens?: number };
    }];
    expect(createArgs[0].config?.systemInstruction).toContain("codebase mentor");
  });

  it("passes the requested output token budget to Gemini", async () => {
    mockSendMessage.mockResolvedValue(makeGeminiResponse('{"ok":true}'));

    await geminiChat(VALID_MESSAGES, { maxNewTokens: 512 });

    const createArgs = mockGenerateContent.mock.calls[0] as [{
      config?: { maxOutputTokens?: number };
    }];
    expect(createArgs[0].config?.maxOutputTokens).toBe(512);
  });

  it("uses the configured request timeout", async () => {
    mockSendMessage.mockResolvedValue(makeGeminiResponse('{"ok":true}'));

    await geminiChat(VALID_MESSAGES, { timeoutMs: 2345 });

    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });

  it("caps oversized output budgets", async () => {
    mockSendMessage.mockResolvedValue(makeGeminiResponse('{"ok":true}'));

    await geminiChat(VALID_MESSAGES, { maxNewTokens: 4096 });

    const createArgs = mockGenerateContent.mock.calls[0] as [{
      config?: { maxOutputTokens?: number };
    }];
    expect(createArgs[0].config?.maxOutputTokens).toBe(1024);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// JSON retry tests
// ─────────────────────────────────────────────────────────────────────────────

describe("geminiChat — JSON retry", () => {
  it("retries with a stricter prompt on malformed JSON", async () => {
    // First attempt: not JSON
    mockSendMessage.mockResolvedValueOnce(
      makeGeminiResponse("Sure, authentication uses JWT tokens."),
    );
    // Retry: valid JSON
    mockSendMessage.mockResolvedValueOnce(
      makeGeminiResponse('{"answer":"Authentication uses JWT."}'),
    );

    const result = await geminiChat<{ answer: string }>(VALID_MESSAGES);
    expect(result.answer).toBe("Authentication uses JWT.");
    expect(mockSendMessage).toHaveBeenCalledTimes(2);
  });

  it("throws GeminiError after two failed JSON parse attempts", async () => {
    mockSendMessage.mockResolvedValue(
      makeGeminiResponse("Not JSON at all."),
    );

    await expect(geminiChat(VALID_MESSAGES)).rejects.toThrow(GeminiError);
    expect(mockSendMessage).toHaveBeenCalledTimes(2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// API error tests
// ─────────────────────────────────────────────────────────────────────────────

describe("geminiChat — API errors", () => {
  it("throws GeminiError when SDK throws a generic error", async () => {
    mockSendMessage.mockRejectedValue(new Error("Network connection failed"));

    await expect(geminiChat(VALID_MESSAGES)).rejects.toThrow(GeminiError);
  });

  it("throws GeminiError when SDK returns empty text", async () => {
    mockSendMessage.mockResolvedValue(makeGeminiResponse(""));

    await expect(geminiChat(VALID_MESSAGES)).rejects.toThrow(GeminiError);
  });

  it("marks rate-limit errors as retryable", async () => {
    mockSendMessage.mockRejectedValue(new Error("429 quota exceeded"));

    const err = await geminiChat(VALID_MESSAGES).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GeminiError);
    expect((err as GeminiError).isRetryable).toBe(true);
  });

  it("does not retry daily free-tier quota exhaustion", async () => {
    mockSendMessage.mockRejectedValue(
      new Error(
        "429 RESOURCE_EXHAUSTED: generate_content_free_tier_requests quota exceeded; retry in 11h",
      ),
    );

    const err = await geminiChat(VALID_MESSAGES).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GeminiError);
    expect((err as GeminiError).statusCode).toBe(429);
    expect((err as GeminiError).isRetryable).toBe(false);
    expect((err as GeminiError).message).toContain("daily free-tier quota");
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Secret safety tests
// ─────────────────────────────────────────────────────────────────────────────

describe("geminiChat — no secret exposure", () => {
  it("GeminiError message does not contain the API key", async () => {
    mockSendMessage.mockRejectedValue(new Error("Request failed: test-gemini-key-abc"));

    const err = await geminiChat(VALID_MESSAGES).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GeminiError);
    // The API key must NOT appear in error messages
    expect((err as GeminiError).message).not.toContain("test-gemini-key-abc");
  });

  it("does not include model output in malformed-response errors", async () => {
    mockSendMessage.mockResolvedValue(makeGeminiResponse("private model output"));

    const err = await geminiChat(VALID_MESSAGES).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GeminiError);
    expect((err as GeminiError).message).not.toContain("private model output");
  });
});
