import type { ChatMessage, ChatOptions } from "./aiTypes.js";
import { messageText, ProviderError } from "./aiTypes.js";

interface CompatibleConfig {
  provider: string;
  baseUrl: string;
  model: string;
  apiKey?: string;
  requiresApiKey: boolean;
}

interface CompatibleResponse {
  choices?: Array<{ message?: { content?: unknown } }>;
}

function extractJson(raw: string, provider: string): unknown {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < start) {
    throw new ProviderError("Provider returned an invalid response.", provider, "invalid_response");
  }
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    throw new ProviderError("Provider returned an invalid response.", provider, "invalid_response");
  }
}

function classifyResponse(
  status: number,
  provider: string,
  body: string,
  retryAfterSeconds?: number,
): ProviderError {
  if (status === 401) return new ProviderError("Provider authentication failed.", provider, "authentication", status);
  if (status === 403) return new ProviderError("Provider access was denied.", provider, "authorization", status);
  if (status === 404) return new ProviderError("Provider model or endpoint was not found.", provider, "not_found", status);
  if (status === 408 || status === 409 || status === 429 || status >= 500) {
    const quota = /daily|per.?day|monthly|per.?month|quota.?exhausted|credits exhausted/i.test(body);
    return new ProviderError(
      quota ? `${provider} quota is exhausted.` : `${provider} is temporarily unavailable.`,
      provider,
      status === 429 ? "rate_limit" : "transient",
      status,
      true,
      retryAfterSeconds,
    );
  }
  return new ProviderError("Provider rejected the request.", provider, "invalid_request", status);
}

export function createCompatibleChat(config: CompatibleConfig) {
  return async function compatibleChat<T = unknown>(
    messages: ChatMessage[],
    opts: ChatOptions = {},
  ): Promise<T> {
    if (!messages.length || messages.length > 20 || messages.some((message) => messageText(message).length > 16_000)) {
      throw new ProviderError("AI request content is invalid or too large.", config.provider, "invalid_request", 400);
    }
    if (config.requiresApiKey && !config.apiKey) {
      throw new ProviderError(`${config.provider} provider is not configured.`, config.provider, "configuration");
    }
    const timeoutMs = Math.max(1_000, Number(opts.timeoutMs ?? process.env["AI_REQUEST_TIMEOUT"] ?? 60_000));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${config.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          ...(config.apiKey ? { Authorization: "Bearer " + config.apiKey } : {}),
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          model: config.model,
          messages,
          max_tokens: Math.min(Math.max(Math.floor(opts.maxNewTokens ?? 768), 64), 1024),
          temperature: opts.temperature ?? 0.2,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const body = await response.clone().text().catch(() => "");
        const retryAfter = response.headers.get("retry-after");
        throw classifyResponse(
          response.status,
          config.provider,
          body,
          retryAfter && Number.isFinite(Number(retryAfter)) ? Number(retryAfter) : undefined,
        );
      }
      const data = (await response.json()) as CompatibleResponse;
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== "string" || !content.trim()) {
        throw new ProviderError("Provider returned an invalid response.", config.provider, "invalid_response");
      }
      try {
        return extractJson(content, config.provider) as T;
      } catch (error) {
        if (opts.responseFormat === "mentor") {
          return {
            answer: content.trim(),
            evidence: [],
            diagram: null,
          } as T;
        }
        throw error;
      }
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new ProviderError("Provider request timed out.", config.provider, "timeout", 504, true);
      }
      throw new ProviderError("Could not reach the AI provider.", config.provider, "network", undefined, true);
    } finally {
      clearTimeout(timer);
    }
  };
}
