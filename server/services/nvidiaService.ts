import type { ChatMessage, ChatOptions } from "./aiTypes.js";
import { messageText, ProviderError } from "./aiTypes.js";

const DEFAULT_BASE_URL = "https://integrate.api.nvidia.com/v1";
const DEFAULT_MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b";
const FREE_LLM_API_BASE_URL = "http://127.0.0.1:31415/v1";
const FREE_LLM_API_MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free";
const DEFAULT_TIMEOUT_MS = 45_000;
const MAX_ATTEMPTS = 2;

interface NvidiaResponse {
  choices?: Array<{
    finish_reason?: string | null;
    message?: {
      content?: unknown;
      reasoning_content?: unknown;
    };
  }>;
}

function parseJsonCandidate(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)?.[1]?.trim();
  const source = fenced ?? raw.trim();
  const start = source.indexOf("{");
  if (start < 0) throw new SyntaxError("No JSON object found");

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < source.length; index += 1) {
    const character = source[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === "\"") inString = false;
      continue;
    }
    if (character === "\"") {
      inString = true;
    } else if (character === "{") {
      depth += 1;
    } else if (character === "}") {
      depth -= 1;
      if (depth === 0) return JSON.parse(source.slice(start, index + 1));
    }
  }
  throw new SyntaxError("Incomplete JSON object");
}

function extractResponse(
  raw: string,
  messages: ChatMessage[],
  provider: "nvidia" | "freellmapi",
  responseFormat?: ChatOptions["responseFormat"],
): unknown {
  try {
    return parseJsonCandidate(raw);
  } catch {
    const expectsMentorAnswer = messages.some((message) =>
      messageText(message).includes('"answer": "string'),
    );
    if ((responseFormat === "mentor" || expectsMentorAnswer) && raw.trim()) {
      return {
        answer: raw.trim(),
        evidence: [],
        diagram: null,
      };
    }
    throw new ProviderError("Provider returned an invalid response.", provider, "invalid_response");
  }
}

function classify(status: number, provider: "nvidia" | "freellmapi", message?: string, retryAfterSeconds?: number): ProviderError {
  if (status === 401) return new ProviderError("Provider authentication failed.", provider, "authentication", status);
  if (status === 403) return new ProviderError("Provider access was denied.", provider, "authorization", status);
  if (status === 429) {
    const daily = /daily|per.?day|quota.?exhausted|credits exhausted/i.test(message ?? "");
    return new ProviderError(
      daily ? "NVIDIA daily quota is exhausted." : "NVIDIA request rate limit reached.",
      provider,
      "rate_limit",
      status,
      true,
      retryAfterSeconds,
    );
  }
  if (status >= 500) return new ProviderError("Provider is temporarily unavailable.", provider, "transient", status, true);
  if (status === 404) return new ProviderError("Provider model or endpoint was not found.", provider, "not_found", status);
  return new ProviderError("Provider rejected the request.", provider, "invalid_request", status);
}

function providerConfig(): {
  provider: "nvidia" | "freellmapi";
  apiKey: string | undefined;
  baseUrl: string;
  model: string;
} {
  const provider = (process.env["AI_PROVIDER"] ?? "nvidia").toLowerCase();
  if (provider === "freellmapi") {
    return {
      provider,
      apiKey: process.env["AI_API_KEY"],
      baseUrl: process.env["FREELLMAPI_BASE_URL"] ?? process.env["AI_BASE_URL"] ?? FREE_LLM_API_BASE_URL,
      model: process.env["FREELLMAPI_MODEL"] ?? FREE_LLM_API_MODEL,
    };
  }
  return {
    provider: "nvidia",
    apiKey: process.env["AI_API_KEY"] ?? process.env["NVIDIA_API_KEY"],
    baseUrl: process.env["AI_BASE_URL"] ?? process.env["NVIDIA_BASE_URL"] ?? DEFAULT_BASE_URL,
    model: process.env["AI_MODEL"] ?? process.env["NVIDIA_MODEL"] ?? DEFAULT_MODEL,
  };
}

function isAllowedBaseUrl(baseUrl: string, provider: "nvidia" | "freellmapi"): boolean {
  try {
    const url = new URL(baseUrl);
    if (url.protocol === "https:") return provider === "nvidia";
    return provider === "freellmapi" && url.protocol === "http:" &&
      (url.hostname === "127.0.0.1" || url.hostname === "localhost");
  } catch {
    return false;
  }
}

async function callApi(
  messages: ChatMessage[],
  maxNewTokens: number,
  timeoutMs: number,
): Promise<string> {
  const config = providerConfig();
  const provider = config.provider;
  const apiKey = config.apiKey;
  if (!apiKey) {
    throw new ProviderError(
      provider === "freellmapi"
        ? "FreeLLMAPI provider is not configured."
        : "NVIDIA provider is not configured.",
      provider,
      "configuration",
    );
  }
  if (!isAllowedBaseUrl(config.baseUrl, provider)) {
    throw new ProviderError(
      `${provider === "freellmapi" ? "FreeLLMAPI" : "NVIDIA"} provider configuration is invalid.`,
      provider,
      "configuration",
    );
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${config.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        max_tokens: Math.min(Math.max(maxNewTokens, 64), 4096),
        temperature: 0.2,
        chat_template_kwargs: {
          enable_thinking: false,
        },
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const body = await response.clone().text().catch(() => "");
      const retryAfter = response.headers.get("retry-after");
      const retryAfterSeconds = retryAfter && Number.isFinite(Number(retryAfter))
        ? Number(retryAfter)
        : undefined;
      throw classify(response.status, provider, body, retryAfterSeconds);
    }
    const data = (await response.json()) as NvidiaResponse;
    const choice = data.choices?.[0];
    if (choice?.finish_reason === "length") {
      throw new ProviderError(
        "NVIDIA generation was incomplete because it reached the output token limit.",
        provider,
        "invalid_response",
      );
    }
    const content = choice?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new ProviderError(
        "NVIDIA returned no user-facing content.",
        provider,
        "invalid_response",
      );
    }
    return content;
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new ProviderError("Provider request timed out.", provider, "timeout", undefined, true);
    }
    throw new ProviderError("Could not reach the AI provider.", provider, "network", undefined, true);
  } finally {
    clearTimeout(timer);
  }
}

export function clearNvidiaConfiguration(): void {
  // Kept as a test-compatible reset hook; configuration is read per request.
}

export async function nvidiaChat<T = unknown>(
  messages: ChatMessage[],
  opts: ChatOptions = {},
): Promise<T> {
  if (!messages.length || messages.length > 20 || messages.some((m) => messageText(m).length > 16_000)) {
    throw new ProviderError("AI request content is invalid or too large.", "nvidia", "invalid_request", 400);
  }
  const requestedTokens = opts.maxNewTokens ?? 1024;
  const timeoutMs = opts.timeoutMs ?? Number(process.env["AI_TIMEOUT_MS"] ?? DEFAULT_TIMEOUT_MS);
  let raw = "";
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      raw = await callApi(
        messages,
        attempt === 0 ? requestedTokens : Math.min(Math.max(requestedTokens * 2, 2048), 4096),
        timeoutMs,
      );
      break;
    } catch (error) {
      if (error instanceof ProviderError && error.kind === "invalid_response" &&
          /reached the output token limit/i.test(error.message) && attempt === 0) {
        continue;
      }
      throw error;
    }
  }
  return extractResponse(raw, messages, providerConfig().provider, opts.responseFormat) as T;
}
