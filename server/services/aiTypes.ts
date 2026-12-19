export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | Array<{ type: "text"; text: string }>;
}

export interface ChatOptions {
  maxNewTokens?: number;
  timeoutMs?: number;
  cacheKey?: string;
  cacheTtlMs?: number;
  temperature?: number;
  responseFormat?: "mentor";
}

export type ProviderErrorKind =
  | "configuration"
  | "authentication"
  | "authorization"
  | "invalid_request"
  | "not_found"
  | "rate_limit"
  | "timeout"
  | "transient"
  | "invalid_response"
  | "network"
  | "unknown";

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly provider: string,
    public readonly kind: ProviderErrorKind,
    public readonly statusCode?: number,
    public readonly isRetryable = false,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface AIProvider {
  chat<T = unknown>(messages: ChatMessage[], opts?: ChatOptions): Promise<T>;
}

export function messageText(message: ChatMessage): string {
  return typeof message.content === "string"
    ? message.content
    : message.content.map((part) => part.text).join("\n");
}
