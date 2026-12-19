/**
 * server/services/geminiService.ts
 *
 * Google Gemini integration using the official @google/genai SDK.
 *
 * Authentication:
 *   Server-side GEMINI_API_KEY environment variable only.
 *   The key is never sent to the browser or included in any response.
 *
 * Configuration:
 *   GEMINI_API_KEY  — required: Google AI Studio API key
 *   GEMINI_MODEL    — optional: model ID (default: gemini-3.8-flash)
 *
 * This service exposes geminiChat<T>() which matches the watsonxService.chat<T>()
 * signature so the aiProvider abstraction can swap providers transparently.
 */

import { GoogleGenAI } from "@google/genai";
import type { ChatMessage, ChatOptions } from "./watsonxService.js";

// ─────────────────────────────────────────────────────────────────────────────
// Error type
// ─────────────────────────────────────────────────────────────────────────────

export class GeminiError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly isRetryable = false,
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

const DEFAULT_MODEL = "gemini-3.8-flash";
const DEFAULT_MAX_OUTPUT_TOKENS = 1024;
const MAX_OUTPUT_TOKENS = 1024;
const DEFAULT_TIMEOUT_MS = 45_000;

/** Maximum number of retry attempts for transient errors (503/UNAVAILABLE) */
const MAX_RETRIES = 1;
/** Base delay in ms for exponential backoff; doubles each retry */
const RETRY_BASE_DELAY_MS = 600;

// ─────────────────────────────────────────────────────────────────────────────
// Retry helper
// ─────────────────────────────────────────────────────────────────────────────

/** Returns true for transient errors that should be retried */
function isTransientError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /503|unavailable|service.?unavailable|temporarily/i.test(message);
}

/** Sleep for the given number of milliseconds */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─────────────────────────────────────────────────────────────────────────────
// SDK client (lazy, created once per process)
// ─────────────────────────────────────────────────────────────────────────────

let _client: GoogleGenAI | null = null;

/**
 * Return a GoogleGenAI client, creating it on first call.
 * Throws GeminiError if GEMINI_API_KEY is not set.
 */
function getClient(): GoogleGenAI {
  if (_client) return _client;

  const apiKey = process.env["GEMINI_API_KEY"];
  if (!apiKey) {
    throw new GeminiError(
      "GEMINI_API_KEY environment variable is not set. " +
        "Copy .env.example to .env and add your Google AI Studio API key.",
    );
  }

  _client = new GoogleGenAI({ apiKey });
  return _client;
}

/**
 * Reset the cached client. Used in tests to simulate key changes.
 */
export function clearGeminiClient(): void {
  _client = null;
}

// ─────────────────────────────────────────────────────────────────────────────
// JSON extraction helper (same as watsonxService)
// ─────────────────────────────────────────────────────────────────────────────

function extractJson(raw: string): unknown {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) {
    throw new SyntaxError("No JSON object found in Gemini response");
  }
  return JSON.parse(raw.slice(start, end + 1));
}

// ─────────────────────────────────────────────────────────────────────────────
// Message conversion
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Convert CodeRamp ChatMessage[] to the format expected by @google/genai.
 *
 * Gemini uses:
 *   - "user" and "model" roles (not "assistant")
 *   - system instructions passed separately, not as a message
 *   - content as a plain string
 *
 * Returns { systemInstruction, history, lastUserText }
 */
function convertMessages(messages: ChatMessage[]): {
  systemInstruction: string | undefined;
  history: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }>;
  lastUserText: string;
} {
  // Extract system message (always first if present)
  let systemInstruction: string | undefined;
  const rest = [...messages];
  if (rest[0]?.role === "system") {
    const sys = rest.shift()!;
    systemInstruction =
      typeof sys.content === "string"
        ? sys.content
        : sys.content.map((c) => c.text).join("\n");
  }

  if (rest.length === 0) {
    throw new GeminiError("No user message provided");
  }

  // The last message must be from the user
  const lastMsg = rest[rest.length - 1]!;
  const lastUserText =
    typeof lastMsg.content === "string"
      ? lastMsg.content
      : lastMsg.content.map((c) => c.text).join("\n");

  // Build history from prior messages (all but the last)
  const history: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];
  for (const msg of rest.slice(0, -1)) {
    const text =
      typeof msg.content === "string"
        ? msg.content
        : msg.content.map((c) => c.text).join("\n");
    history.push({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text }],
    });
  }

  return { systemInstruction, history, lastUserText };
}

// ─────────────────────────────────────────────────────────────────────────────
// Raw call
// ─────────────────────────────────────────────────────────────────────────────

async function callGeminiApi(
  messages: ChatMessage[],
  modelId: string,
  maxOutputTokens: number,
  timeoutMs: number,
): Promise<string> {
  const client = getClient();
  const { systemInstruction, history, lastUserText } = convertMessages(messages);

  try {
    const request = client.models.generateContent({
      model: modelId,
      contents: [
        ...history,
        { role: "user", parts: [{ text: lastUserText }] },
      ],
      config: {
        ...(systemInstruction ? { systemInstruction } : {}),
        maxOutputTokens,
      },
    });
    let timeoutHandle: ReturnType<typeof setTimeout>;
    const timeout = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(
        () => reject(new GeminiError("Gemini request timed out.", 504)),
        timeoutMs,
      );
    });
    let result: Awaited<typeof request>;
    try {
      result = await Promise.race([request, timeout]);
    } finally {
      clearTimeout(timeoutHandle!);
    }

    const text = result.text;
    if (typeof text !== "string" || text.trim() === "") {
      throw new GeminiError("Gemini returned an empty response");
    }

    return text;
  } catch (err) {
    if (err instanceof GeminiError) throw err;

    // Wrap SDK errors
    const message = err instanceof Error ? err.message : String(err);

    // Service outages are transient. Daily free-tier quota exhaustion is not
    // retryable and should not trigger another request attempt.
    const is503 = /503|unavailable|service.?unavailable|temporarily/i.test(message);
    const isDailyQuota = /generate_content_free_tier_requests|per.?day|retry in \d+h/i.test(message);
    const isRateLimit = !isDailyQuota && /quota|rate.limit|429/i.test(message);
    const isRetryable = is503 || isRateLimit;
    const statusCode = /429/.test(message) ? 429 : /503/.test(message) ? 503 : undefined;

    throw new GeminiError(
      isDailyQuota
        ? "Gemini daily free-tier quota is exhausted. Try again after the quota resets or use a different AI provider."
        : is503
          ? "Gemini is temporarily unavailable. Please try again in a moment."
        : isRateLimit
          ? "Gemini request rate limit reached."
          : "Gemini request failed. Check the provider configuration and try again.",
      statusCode,
      isRetryable,
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Call the Gemini API with automatic retry on transient 503 errors.
 * Uses exponential backoff: 600ms, 1200ms.
 * Does NOT retry on 400/401/403/404 (non-retryable).
 */
async function callGeminiApiWithRetry(
  messages: ChatMessage[],
  modelId: string,
  maxOutputTokens: number,
  timeoutMs: number,
): Promise<string> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await callGeminiApi(messages, modelId, maxOutputTokens, timeoutMs);
    } catch (err) {
      lastErr = err;
      if (err instanceof GeminiError && err.isRetryable && attempt < MAX_RETRIES) {
        await sleep(RETRY_BASE_DELAY_MS * Math.pow(2, attempt));
        continue;
      }
      // Not retryable or retry limit reached — throw immediately
      throw err;
    }
  }
  // Should not reach here, but satisfy TypeScript
  throw lastErr;
}

/**
 * Send messages to the Gemini API and return parsed JSON.
 *
 * Transient 503 errors are retried up to MAX_RETRIES times with backoff.
 * On first attempt: call the API and JSON-parse the response.
 * On malformed JSON: retry once with a stricter instruction.
 * On second failure: throw GeminiError.
 *
 * Signature matches watsonxService.chat() for transparent provider swapping.
 */
export async function geminiChat<T = unknown>(
  messages: ChatMessage[],
  opts: ChatOptions = {},
): Promise<T> {
  const modelId = process.env["GEMINI_MODEL"] ?? DEFAULT_MODEL;
  const maxOutputTokens = Math.min(
    Math.max(Math.floor(opts.maxNewTokens ?? DEFAULT_MAX_OUTPUT_TOKENS), 64),
    MAX_OUTPUT_TOKENS,
  );
  const timeoutMs = Math.max(
    1_000,
    Number(opts.timeoutMs ?? process.env["AI_TIMEOUT_MS"] ?? DEFAULT_TIMEOUT_MS),
  );

  let rawContent: string;
  try {
    rawContent = await callGeminiApiWithRetry(
      messages,
      modelId,
      maxOutputTokens,
      timeoutMs,
    );
  } catch (err) {
    throw err;
  }

  // Attempt 1: parse
  try {
    return extractJson(rawContent) as T;
  } catch {
    if (opts.responseFormat === "mentor") {
      return {
        answer: rawContent.trim(),
        evidence: [],
        diagram: null,
      } as T;
    }

    // Attempt 2: retry with stricter instruction appended
    const stricterMessages: ChatMessage[] = [
      ...messages,
      { role: "assistant", content: rawContent },
      {
        role: "user",
        content: [
          {
            type: "text",
            text:
              "Your previous response was not valid JSON. " +
              "Respond ONLY with the JSON object — no prose, no markdown, no code fences. " +
              "The response must start with { and end with }.",
          },
        ],
      },
    ];

    let retryContent: string;
    try {
      retryContent = await callGeminiApiWithRetry(
        stricterMessages,
        modelId,
        maxOutputTokens,
        timeoutMs,
      );
    } catch (err) {
      throw err;
    }

    try {
      return extractJson(retryContent) as T;
    } catch {
      throw new GeminiError(
        "Gemini response could not be parsed as JSON after retry.",
      );
    }
  }
}
