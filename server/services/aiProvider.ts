/**
 * server/services/aiProvider.ts
 *
 * Minimal AI provider abstraction for CodeRamp.
 *
 * Supported providers (set via AI_PROVIDER env var):
 *   freellmapi — local FreeLLMAPI OpenAI-compatible gateway
 *   nvidia   — NVIDIA NIM OpenAI-compatible API
 *   gemini   — Google Gemini via @google/genai
 *   watsonx  — IBM watsonx.ai (requires WATSONX_* credentials)
 *
 * When USE_DEMO=true, this module is never called for Mentor operations —
 * the demo mentor route bypasses it entirely. If chat() is accidentally
 * called in demo mode it throws a clear error rather than silently hitting Gemini.
 *
 * Callers import { chat } from "./aiProvider.js" and are provider-agnostic.
 */

import type { ChatMessage, ChatOptions } from "./aiTypes.js";
import { chat, configuredProvider } from "./aiRouter.js";

// ─────────────────────────────────────────────────────────────────────────────
// Provider interface
// ─────────────────────────────────────────────────────────────────────────────

export type { AIProvider } from "./aiTypes.js";

// ─────────────────────────────────────────────────────────────────────────────
// Re-export shared types so callers can use aiProvider as a single import
// ─────────────────────────────────────────────────────────────────────────────

export type { ChatMessage, ChatOptions };

export { chat, configuredProvider };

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
