/**
 * server/services/aiProvider.ts
 *
 * Minimal AI provider abstraction for CodeRamp.
 *
 * Supported providers (set via AI_PROVIDER env var):
 *   gemini   — Google Gemini via @google/genai  (default / live mode)
 *   watsonx  — IBM watsonx.ai (requires WATSONX_* credentials)
 *
 * When USE_DEMO=true, this module is never called for Mentor operations —
 * the demo mentor route bypasses it entirely. If chat() is accidentally
 * called in demo mode it throws a clear error rather than silently hitting Gemini.
 *
 * Callers import { chat } from "./aiProvider.js" and are provider-agnostic.
 */

import type { ChatMessage, ChatOptions } from "./watsonxService.js";

// ─────────────────────────────────────────────────────────────────────────────
// Provider interface
// ─────────────────────────────────────────────────────────────────────────────

export interface AIProvider {
  chat<T = unknown>(messages: ChatMessage[], opts?: ChatOptions): Promise<T>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Re-export shared types so callers can use aiProvider as a single import
// ─────────────────────────────────────────────────────────────────────────────

export type { ChatMessage, ChatOptions };

// ─────────────────────────────────────────────────────────────────────────────
// Routed chat function
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Routed AI chat call.
 *
 * Routes to the provider selected by AI_PROVIDER (default: gemini).
 * Throws immediately if USE_DEMO=true — demo mode must never reach this path.
 * Signature is identical to watsonxService.chat() so existing callers
 * need only change their import path.
 */
export async function chat<T = unknown>(
  messages: ChatMessage[],
  opts?: ChatOptions,
): Promise<T> {
  // Guard: demo mode must never reach live AI
  if (process.env["USE_DEMO"] === "true") {
    throw new Error(
      "Live AI Mentor is not available in demo mode. " +
        "Set USE_DEMO=false and provide GEMINI_API_KEY to use live AI.",
    );
  }

  const providerName = (process.env["AI_PROVIDER"] ?? "gemini").toLowerCase();

  if (providerName === "gemini") {
    const { geminiChat } = await import("./geminiService.js");
    return geminiChat<T>(messages, opts);
  }

  if (providerName === "watsonx") {
    const { chat: watsonxChat } = await import("./watsonxService.js");
    return watsonxChat<T>(messages, opts);
  }

  throw new Error(
    `Unknown AI_PROVIDER "${providerName}". Supported values: gemini, watsonx`,
  );
}
