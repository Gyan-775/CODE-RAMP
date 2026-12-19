import { createHash } from "node:crypto";
import { geminiChat, GeminiError } from "./geminiService.js";
import { groqChat, isGroqConfigured } from "./groqService.js";
import { nvidiaChat } from "./nvidiaService.js";
import { ollamaChat, isOllamaConfigured } from "./ollamaService.js";
import type { ChatMessage, ChatOptions } from "./aiTypes.js";
import { ProviderError } from "./aiTypes.js";

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_CONCURRENCY = 1;
const DEFAULT_RPM_LIMIT = 60;
const inFlight = new Map<string, Promise<unknown>>();

interface ProviderLimiter {
  active: number;
  startedAt: number[];
}

interface ProviderHealth {
  cooldownUntil: number;
  failures: number;
  lastCategory?: string;
}

const limiters: Record<string, ProviderLimiter> = {
  nvidia: { active: 0, startedAt: [] },
  gemini: { active: 0, startedAt: [] },
  groq: { active: 0, startedAt: [] },
  ollama: { active: 0, startedAt: [] },
};

const health: Record<string, ProviderHealth> = {
  nvidia: { cooldownUntil: 0, failures: 0 },
  gemini: { cooldownUntil: 0, failures: 0 },
  groq: { cooldownUntil: 0, failures: 0 },
  ollama: { cooldownUntil: 0, failures: 0 },
};

function providerLimit(): number {
  const value = Number(process.env["AI_MAX_CONCURRENCY"] ?? DEFAULT_MAX_CONCURRENCY);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : DEFAULT_MAX_CONCURRENCY;
}

function rpmLimit(): number {
  const value = Number(process.env["AI_RPM_LIMIT"] ?? DEFAULT_RPM_LIMIT);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : DEFAULT_RPM_LIMIT;
}

export type ProviderName = "nvidia" | "gemini" | "groq" | "ollama";

export function configuredProvider(): ProviderName | "freellmapi" | "watsonx" {
  const configured = process.env["AI_PROVIDER"]?.trim().toLowerCase();
  if (!configured || configured === "nvidia") return "nvidia";
  if (configured === "gemini" || configured === "groq" || configured === "ollama" ||
      configured === "freellmapi" || configured === "watsonx") return configured;
  throw new Error(`Unknown AI_PROVIDER "${configured}".`);
}

function hasProviderCredentials(provider: ProviderName): boolean {
  if (provider === "nvidia") return Boolean(process.env["NVIDIA_API_KEY"] ?? process.env["AI_API_KEY"]);
  if (provider === "gemini") return Boolean(process.env["GEMINI_API_KEY"]);
  if (provider === "groq") return isGroqConfigured();
  return isOllamaConfigured();
}

function fallbackEnabled(): boolean {
  return process.env["AI_FALLBACK_ENABLED"] === "true";
}

function isRetryable(error: unknown): boolean {
  if (error instanceof ProviderError) {
    return error.isRetryable || error.statusCode === 408 || error.statusCode === 409 ||
      error.statusCode === 429 || (error.statusCode !== undefined && error.statusCode >= 500 && error.statusCode <= 504);
  }
  if (error instanceof GeminiError) return error.isRetryable || error.statusCode === 429 ||
    (error.statusCode !== undefined && error.statusCode >= 500 && error.statusCode <= 504);
  return error instanceof Error && /timeout|timed out|network|reach|temporarily|unavailable/i.test(error.message);
}

function category(error: unknown): string {
  if (error instanceof ProviderError) {
    if (error.kind === "rate_limit") {
      return /quota|daily|monthly/i.test(error.message) ? "quota_exhausted" : "rate_limit";
    }
    return error.kind;
  }
  if (error instanceof GeminiError) return /quota|daily|monthly/i.test(error.message) ? "quota_exhausted" : "provider";
  return "unknown";
}

function providerErrorName(error: unknown): string {
  return error instanceof ProviderError ? error.provider : error instanceof GeminiError ? "gemini" : "unknown";
}

function cooldown(provider: ProviderName, error: unknown): void {
  const state = health[provider];
  if (!state) return;
  state.failures += 1;
  state.lastCategory = category(error);
  const quota = state.lastCategory === "quota_exhausted";
  state.cooldownUntil = Date.now() + (quota ? 15 * 60_000 : Math.min(60_000, 2 ** state.failures * 1_000));
}

function markHealthy(provider: ProviderName): void {
  const state = health[provider];
  if (!state) return;
  state.failures = 0;
  state.cooldownUntil = 0;
  delete state.lastCategory;
}

async function acquire(provider: ProviderName): Promise<() => void> {
  const limiter = limiters[provider]!;
  if (!limiter) throw new Error(`Unknown provider limiter "${provider}".`);
  while (true) {
    const now = Date.now();
    limiter.startedAt = limiter.startedAt.filter((time) => now - time < 60_000);
    if (limiter.active < providerLimit() && limiter.startedAt.length < rpmLimit()) {
      limiter.active += 1;
      limiter.startedAt.push(now);
      return () => {
        limiter.active = Math.max(0, limiter.active - 1);
      };
    }
    const rateWait = limiter.startedAt.length >= rpmLimit()
      ? Math.max(100, (limiter.startedAt[0] ?? now) + 60_000 - now)
      : 100;
    await new Promise<void>((resolve) => setTimeout(resolve, rateWait));
  }
}

async function runProvider<T>(provider: ProviderName, messages: ChatMessage[], options: ChatOptions): Promise<T> {
  const release = await acquire(provider);
  const started = Date.now();
  try {
    const result = provider === "nvidia"
      ? await nvidiaChat<T>(messages, options)
      : provider === "gemini"
        ? await geminiChat<T>(messages, options)
        : provider === "groq"
          ? await groqChat<T>(messages, options)
          : await ollamaChat<T>(messages, options);
    markHealthy(provider);
    console.log(`[AI] ${provider.toUpperCase()} request successful (${Date.now() - started}ms)`);
    return result;
  } catch (error) {
    cooldown(provider, error);
    console.warn(`[AI] ${provider.toUpperCase()} failed (${category(error)})`);
    throw error;
  } finally {
    release();
  }
}

function providerOrder(primary: ReturnType<typeof configuredProvider>): ProviderName[] {
  const all: ProviderName[] = ["nvidia", "gemini", "groq", "ollama"];
  if (primary === "freellmapi" || primary === "watsonx") return ["nvidia", "gemini", "groq", "ollama"];
  return [primary, ...all.filter((provider) => provider !== primary)];
}

async function tryProvider<T>(
  provider: ProviderName,
  messages: ChatMessage[],
  options: ChatOptions,
  required: boolean,
): Promise<T> {
  const state = health[provider]!;
  if (!required && !hasProviderCredentials(provider)) {
    throw new ProviderError(`${provider} provider is not configured.`, provider, "configuration");
  }
  if (state && state.cooldownUntil > Date.now()) {
    throw new ProviderError(`${provider} is cooling down after a recent failure.`, provider, "transient", 503, true);
  }
  let lastError: unknown;
  const attempts = 1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await runProvider<T>(provider, messages, options);
    } catch (error) {
      lastError = error;
      if (!isRetryable(error) || attempt === attempts - 1) throw error;
      const retryAfter = error instanceof ProviderError ? error.retryAfterSeconds : undefined;
      await new Promise<void>((resolve) => setTimeout(resolve, retryAfter ? retryAfter * 1000 : 250 * 2 ** attempt + Math.floor(Math.random() * 100)));
    }
  }
  throw lastError;
}

export async function chat<T = unknown>(messages: ChatMessage[], opts: ChatOptions = {}): Promise<T> {
  if (process.env["USE_DEMO"] === "true") throw new Error("Live AI is disabled in demo mode.");
  const options = {
    ...opts,
    timeoutMs: Math.min(
      30_000,
      Math.max(1_000, opts.timeoutMs ?? Number(process.env["AI_REQUEST_TIMEOUT"] ?? process.env["AI_TIMEOUT_MS"] ?? DEFAULT_TIMEOUT_MS)),
    ),
  };
  const key = createHash("sha256").update(JSON.stringify({ messages, options, provider: configuredProvider() })).digest("hex");
  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;
  const request = (async () => {
    const primary = configuredProvider();
    if (primary === "freellmapi") {
      return nvidiaChat<T>(messages, options);
    }
    if (primary === "watsonx") {
      const { chat: watsonxChat } = await import("./watsonxService.js");
      return watsonxChat<T>(messages, options);
    }
    const order = providerOrder(primary);
    let lastError: unknown;
    for (const provider of order) {
      if (!fallbackEnabled() && provider !== primary) break;
      try {
        if (provider !== primary) console.warn(`[AI] Switching to ${provider.toUpperCase()}`);
        return await tryProvider<T>(provider, messages, options, provider === primary);
      } catch (error) {
        lastError = error;
        if (error instanceof ProviderError && !isRetryable(error)) {
          if (error.kind === "configuration" || error.kind === "not_found" ||
              error.kind === "invalid_response") continue;
          throw error;
        }
      }
    }
    console.error("[AI] All providers unavailable");
    const lastCategory = category(lastError);
    throw new ProviderError(
      lastCategory === "quota_exhausted"
        ? "All configured AI providers have exhausted their quotas."
        : "All configured AI providers are temporarily unavailable.",
      "ai-router",
      lastCategory === "quota_exhausted" ? "rate_limit" : "transient",
      503,
      true,
    );
  })().finally(() => {
    inFlight.delete(key);
  });
  inFlight.set(key, request);
  return request;
}

export function clearAiRouterState(): void {
  inFlight.clear();
  for (const provider of Object.keys(limiters) as ProviderName[]) {
    limiters[provider]!.active = 0;
    limiters[provider]!.startedAt = [];
    health[provider]!.cooldownUntil = 0;
    health[provider]!.failures = 0;
    delete health[provider]!.lastCategory;
  }
}

export type { ChatMessage, ChatOptions };
