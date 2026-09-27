/**
 * server/services/watsonxService.ts
 *
 * IBM watsonx.ai integration using the official documented Chat API.
 *
 * Authentication:
 *   IBM Cloud IAM bearer token exchange:
 *   POST https://iam.cloud.ibm.com/identity/token
 *   Token is cached and refreshed when within TOKEN_REFRESH_BUFFER_MS of expiry.
 *
 * Inference endpoint:
 *   POST {WATSONX_URL}/ml/v1/text/chat?version=2024-05-31
 *   Documented at: https://cloud.ibm.com/apidocs/watsonx-ai#text-chat
 *
 * Credentials are server-side only. They are never sent to the browser.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | Array<{ type: "text"; text: string }>;
}

export interface ChatOptions {
  /** Override the default max_new_tokens for this call */
  maxNewTokens?: number;
}

export class WatsonxError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly isRetryable = false,
  ) {
    super(message);
    this.name = "WatsonxError";
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// IAM token cache
// ─────────────────────────────────────────────────────────────────────────────

const IAM_TOKEN_URL = "https://iam.cloud.ibm.com/identity/token";
/** Refresh the token this many ms before it actually expires */
const TOKEN_REFRESH_BUFFER_MS = 60_000;
const CHAT_API_VERSION = "2024-05-31";

interface TokenCache {
  accessToken: string;
  /** Unix ms when this token expires */
  expiresAtMs: number;
}

let _tokenCache: TokenCache | null = null;

/**
 * Fetch a fresh IAM bearer token using the IBM Cloud API key.
 * Exported for testing.
 */
export async function fetchIAMToken(apiKey: string): Promise<TokenCache> {
  const body = new URLSearchParams({
    grant_type: "urn:ibm:params:oauth:grant-type:apikey",
    apikey: apiKey,
  });

  const res = await fetch(IAM_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    throw new WatsonxError(
      `IAM token request failed: HTTP ${res.status}`,
      res.status,
      res.status >= 500,
    );
  }

  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
  };

  if (!data.access_token) {
    throw new WatsonxError("IAM response missing access_token");
  }

  const expiresInMs = (data.expires_in ?? 3600) * 1000;
  return {
    accessToken: data.access_token,
    expiresAtMs: Date.now() + expiresInMs,
  };
}

/**
 * Return a valid IAM bearer token, refreshing from cache if necessary.
 */
async function getToken(): Promise<string> {
  const now = Date.now();
  if (
    _tokenCache &&
    now < _tokenCache.expiresAtMs - TOKEN_REFRESH_BUFFER_MS
  ) {
    return _tokenCache.accessToken;
  }

  const apiKey = process.env["WATSONX_API_KEY"];
  if (!apiKey) {
    throw new WatsonxError(
      "WATSONX_API_KEY environment variable is not set. " +
        "Copy .env.example to .env and add your IBM Cloud API key.",
    );
  }

  _tokenCache = await fetchIAMToken(apiKey);
  return _tokenCache.accessToken;
}

/**
 * Clear the token cache. Used in tests to reset state between runs.
 */
export function clearTokenCache(): void {
  _tokenCache = null;
}

/**
 * Inject a token cache entry directly. Used in tests.
 */
export function injectTokenCache(cache: TokenCache): void {
  _tokenCache = cache;
}

// ─────────────────────────────────────────────────────────────────────────────
// Chat API call
// ─────────────────────────────────────────────────────────────────────────────

/** Raw response shape from the watsonx.ai Chat API */
interface ChatApiResponse {
  choices?: Array<{
    message?: {
      role?: string;
      content?: string;
    };
    finish_reason?: string;
  }>;
}

/**
 * Call the watsonx.ai Chat API and return the raw text content of the first choice.
 * Throws WatsonxError on HTTP failure.
 */
async function callChatApi(
  messages: ChatMessage[],
  maxNewTokens: number,
): Promise<string> {
  const token = await getToken();

  const watsonxUrl = process.env["WATSONX_URL"];
  const projectId = process.env["WATSONX_PROJECT_ID"];
  const modelId = process.env["WATSONX_MODEL_ID"];

  if (!watsonxUrl) throw new WatsonxError("WATSONX_URL environment variable is not set.");
  if (!projectId) throw new WatsonxError("WATSONX_PROJECT_ID environment variable is not set.");
  if (!modelId) throw new WatsonxError("WATSONX_MODEL_ID environment variable is not set.");

  const endpoint = `${watsonxUrl}/ml/v1/text/chat?version=${CHAT_API_VERSION}`;

  const body = {
    model_id: modelId,
    project_id: projectId,
    messages,
    parameters: {
      max_new_tokens: maxNewTokens,
      time_limit: 30_000,
    },
  };

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new WatsonxError(
      `watsonx.ai Chat API error: HTTP ${res.status}`,
      res.status,
      res.status >= 500,
    );
  }

  const data = (await res.json()) as ChatApiResponse;
  const content = data.choices?.[0]?.message?.content;

  if (typeof content !== "string") {
    throw new WatsonxError("Unexpected Chat API response shape: missing choices[0].message.content");
  }

  return content;
}

// ─────────────────────────────────────────────────────────────────────────────
// JSON extraction helper
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Extract a JSON object from a string that may contain surrounding prose.
 * Looks for the first `{` ... last `}` substring.
 */
function extractJson(raw: string): unknown {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) {
    throw new SyntaxError("No JSON object found in model response");
  }
  return JSON.parse(raw.slice(start, end + 1));
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Send messages to the watsonx.ai Chat API and return parsed JSON.
 *
 * On first attempt: call the API and JSON-parse the response.
 * On malformed JSON: retry once, appending a stricter schema reminder.
 * On second failure: throw WatsonxError.
 */
export async function chat<T = unknown>(
  messages: ChatMessage[],
  opts: ChatOptions = {},
): Promise<T> {
  const maxNewTokens = opts.maxNewTokens ?? 1024;

  let rawContent: string;
  try {
    rawContent = await callChatApi(messages, maxNewTokens);
  } catch (err) {
    throw err; // propagate HTTP errors directly
  }

  // Attempt 1: parse
  try {
    return extractJson(rawContent) as T;
  } catch {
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
      retryContent = await callChatApi(stricterMessages, maxNewTokens);
    } catch (err) {
      throw err;
    }

    try {
      return extractJson(retryContent) as T;
    } catch {
      throw new WatsonxError(
        "watsonx.ai response could not be parsed as JSON after retry. " +
          `Raw content: ${retryContent.slice(0, 200)}`,
      );
    }
  }
}
