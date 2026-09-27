import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  chat,
  fetchIAMToken,
  clearTokenCache,
  injectTokenCache,
  WatsonxError,
  type ChatMessage,
} from "../../server/services/watsonxService.js";

// ─────────────────────────────────────────────────────────────────────────────
// Mock global fetch
// ─────────────────────────────────────────────────────────────────────────────

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

function makeOkResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: () => Promise.resolve(body),
  } as unknown as Response;
}

function makeErrorResponse(status: number): Response {
  return {
    ok: false,
    status,
    json: () => Promise.resolve({ error: "error" }),
  } as unknown as Response;
}

/** Build a Chat API response wrapping the given content string */
function makeChatResponse(content: string): Response {
  return makeOkResponse({
    choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }],
  });
}

const MOCK_IAM_RESPONSE = {
  access_token: "test-iam-token-abc123",
  expires_in: 3600,
};

const VALID_ENV = {
  WATSONX_API_KEY: "test-api-key",
  WATSONX_URL: "https://us-south.ml.cloud.ibm.com",
  WATSONX_PROJECT_ID: "test-project-id",
  WATSONX_MODEL_ID: "ibm/granite-3-8b-instruct",
};

beforeEach(() => {
  mockFetch.mockReset();
  clearTokenCache();
  // Set required env vars
  for (const [k, v] of Object.entries(VALID_ENV)) {
    process.env[k] = v;
  }
});

afterEach(() => {
  // Clean up env vars
  for (const k of Object.keys(VALID_ENV)) {
    delete process.env[k];
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// fetchIAMToken
// ─────────────────────────────────────────────────────────────────────────────

describe("fetchIAMToken", () => {
  it("returns an access token and expiry on success", async () => {
    mockFetch.mockResolvedValueOnce(makeOkResponse(MOCK_IAM_RESPONSE));
    const result = await fetchIAMToken("my-api-key");
    expect(result.accessToken).toBe("test-iam-token-abc123");
    expect(result.expiresAtMs).toBeGreaterThan(Date.now());
  });

  it("includes the API key in the request body", async () => {
    mockFetch.mockResolvedValueOnce(makeOkResponse(MOCK_IAM_RESPONSE));
    await fetchIAMToken("my-specific-key");
    const callArgs = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(callArgs[1]?.body).toContain("apikey=my-specific-key");
    expect(callArgs[1]?.body).toContain("grant_type=urn%3Aibm%3Aparams%3Aoauth%3Agrant-type%3Aapikey");
  });

  it("throws WatsonxError on HTTP 400", async () => {
    mockFetch.mockResolvedValueOnce(makeErrorResponse(400));
    await expect(fetchIAMToken("bad-key")).rejects.toThrow(WatsonxError);
  });

  it("throws WatsonxError on HTTP 500 with isRetryable=true", async () => {
    mockFetch.mockResolvedValueOnce(makeErrorResponse(500));
    const err = await fetchIAMToken("key").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(WatsonxError);
    expect((err as WatsonxError).isRetryable).toBe(true);
  });

  it("throws WatsonxError if access_token is missing from response", async () => {
    mockFetch.mockResolvedValueOnce(makeOkResponse({ expires_in: 3600 }));
    await expect(fetchIAMToken("key")).rejects.toThrow("missing access_token");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Token caching and refresh
// ─────────────────────────────────────────────────────────────────────────────

describe("token caching", () => {
  it("reuses a cached token without fetching again", async () => {
    // First call: IAM + chat
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(MOCK_IAM_RESPONSE))
      .mockResolvedValueOnce(makeChatResponse('{"answer":"hello"}'));

    // Second call: only chat (token reused)
    mockFetch.mockResolvedValueOnce(makeChatResponse('{"answer":"world"}'));

    const msgs: ChatMessage[] = [{ role: "user", content: "hi" }];
    await chat(msgs);
    await chat(msgs);

    // fetch called 3 times total: IAM, chat1, chat2 — NOT 4 (no second IAM call)
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it("refreshes the token when it is about to expire", async () => {
    // Inject a nearly-expired token (expires 30s from now, buffer is 60s)
    injectTokenCache({
      accessToken: "old-token",
      expiresAtMs: Date.now() + 30_000,
    });

    // Will need new IAM + chat
    mockFetch
      .mockResolvedValueOnce(makeOkResponse({ ...MOCK_IAM_RESPONSE, access_token: "new-token" }))
      .mockResolvedValueOnce(makeChatResponse('{"ok":true}'));

    const msgs: ChatMessage[] = [{ role: "user", content: "hello" }];
    await chat(msgs);

    const chatCall = mockFetch.mock.calls[1] as [string, RequestInit];
    const authHeader = (chatCall[1]?.headers as Record<string, string>)?.["Authorization"];
    expect(authHeader).toBe("Bearer new-token");
  });

  it("uses a still-valid cached token without refreshing", async () => {
    injectTokenCache({
      accessToken: "valid-token",
      expiresAtMs: Date.now() + 600_000, // 10 minutes from now
    });

    mockFetch.mockResolvedValueOnce(makeChatResponse('{"ok":true}'));

    const msgs: ChatMessage[] = [{ role: "user", content: "hello" }];
    await chat(msgs);

    // Only one call (chat), no IAM call
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const chatCall = mockFetch.mock.calls[0] as [string, RequestInit];
    const authHeader = (chatCall[0] as string);
    expect(authHeader).toContain("/ml/v1/text/chat");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// chat()
// ─────────────────────────────────────────────────────────────────────────────

describe("chat", () => {
  beforeEach(() => {
    // Pre-inject a valid token so IAM call is skipped
    injectTokenCache({
      accessToken: "valid-token",
      expiresAtMs: Date.now() + 600_000,
    });
  });

  it("returns parsed JSON on a well-formed response", async () => {
    mockFetch.mockResolvedValueOnce(
      makeChatResponse('{"answer":"Hello","evidence":[]}'),
    );
    const result = await chat<{ answer: string }>([
      { role: "user", content: "hi" },
    ]);
    expect(result.answer).toBe("Hello");
  });

  it("extracts JSON embedded in surrounding prose", async () => {
    mockFetch.mockResolvedValueOnce(
      makeChatResponse('Sure! Here you go:\n{"value":42}\nHope that helps.'),
    );
    const result = await chat<{ value: number }>([
      { role: "user", content: "give me json" },
    ]);
    expect(result.value).toBe(42);
  });

  it("sends model_id, project_id, and messages in the request body", async () => {
    mockFetch.mockResolvedValueOnce(makeChatResponse('{"ok":true}'));
    const msgs: ChatMessage[] = [{ role: "user", content: "test" }];
    await chat(msgs);

    const callArgs = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(callArgs[1]?.body as string) as {
      model_id: string;
      project_id: string;
      messages: unknown[];
    };
    expect(body.model_id).toBe("ibm/granite-3-8b-instruct");
    expect(body.project_id).toBe("test-project-id");
    expect(body.messages).toHaveLength(1);
  });

  it("includes version query parameter in the endpoint URL", async () => {
    mockFetch.mockResolvedValueOnce(makeChatResponse('{"ok":true}'));
    await chat([{ role: "user", content: "test" }]);
    const url = (mockFetch.mock.calls[0] as [string])[0];
    expect(url).toContain("version=2024-05-31");
  });

  it("sends Authorization: Bearer header", async () => {
    mockFetch.mockResolvedValueOnce(makeChatResponse('{"ok":true}'));
    await chat([{ role: "user", content: "test" }]);
    const headers = (mockFetch.mock.calls[0] as [string, RequestInit])[1]
      ?.headers as Record<string, string>;
    expect(headers["Authorization"]).toBe("Bearer valid-token");
  });

  it("retries with a stricter prompt on malformed JSON (first attempt)", async () => {
    // First attempt: model returns prose, not JSON
    mockFetch.mockResolvedValueOnce(makeChatResponse("Sure, the answer is 42."));
    // Retry attempt: model returns valid JSON
    mockFetch.mockResolvedValueOnce(makeChatResponse('{"answer":42}'));

    const result = await chat<{ answer: number }>([
      { role: "user", content: "question" },
    ]);
    expect(result.answer).toBe(42);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("throws WatsonxError after two failed JSON parse attempts", async () => {
    mockFetch.mockResolvedValue(makeChatResponse("Not JSON at all."));
    await expect(
      chat([{ role: "user", content: "question" }]),
    ).rejects.toThrow(WatsonxError);
  });

  it("throws WatsonxError on HTTP 401", async () => {
    mockFetch.mockResolvedValueOnce(makeErrorResponse(401));
    await expect(
      chat([{ role: "user", content: "test" }]),
    ).rejects.toThrow(WatsonxError);
  });

  it("throws WatsonxError when WATSONX_URL is not set", async () => {
    delete process.env["WATSONX_URL"];
    await expect(
      chat([{ role: "user", content: "test" }]),
    ).rejects.toThrow("WATSONX_URL");
  });

  it("throws WatsonxError when WATSONX_API_KEY is not set (no cached token)", async () => {
    clearTokenCache();
    delete process.env["WATSONX_API_KEY"];
    await expect(
      chat([{ role: "user", content: "test" }]),
    ).rejects.toThrow("WATSONX_API_KEY");
  });

  it("respects custom maxNewTokens option", async () => {
    mockFetch.mockResolvedValueOnce(makeChatResponse('{"ok":true}'));
    await chat([{ role: "user", content: "test" }], { maxNewTokens: 512 });
    const body = JSON.parse(
      (mockFetch.mock.calls[0] as [string, RequestInit])[1]?.body as string,
    ) as { parameters: { max_new_tokens: number } };
    expect(body.parameters.max_new_tokens).toBe(512);
  });
});
