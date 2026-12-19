import { afterEach, describe, expect, it, vi } from "vitest";
import { nvidiaChat } from "../../server/services/nvidiaService.js";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete process.env["NVIDIA_API_KEY"];
  delete process.env["NVIDIA_BASE_URL"];
  delete process.env["NVIDIA_MODEL"];
  delete process.env["AI_PROVIDER"];
  delete process.env["AI_API_KEY"];
  delete process.env["AI_BASE_URL"];
  delete process.env["AI_MODEL"];
});

describe("nvidiaService", () => {
  it("rejects a missing API key", async () => {
    delete process.env["AI_PROVIDER"];
    delete process.env["AI_API_KEY"];
    delete process.env["NVIDIA_API_KEY"];
    await expect(nvidiaChat([{ role: "user", content: "hello" }])).rejects.toMatchObject({
      kind: "configuration",
    });
  });

  it("parses a successful completion", async () => {
    process.env["NVIDIA_API_KEY"] = "test-key";
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: '{"answer":"ok"}' } }],
    }), { status: 200 }));
    await expect(nvidiaChat<{ answer: string }>([{ role: "user", content: "hello" }])).resolves.toEqual({ answer: "ok" });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "https://integrate.api.nvidia.com/v1/chat/completions",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: "Bearer test-key" }),
      }),
    );
  });

  it("uses the verified Nemotron Lightning model by default", async () => {
    process.env["NVIDIA_API_KEY"] = "test-key";
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ finish_reason: "stop", message: { content: '{"answer":"ok"}', reasoning_content: "internal" } }],
    }), { status: 200 }));

    await expect(nvidiaChat<{ answer: string }>([{ role: "user", content: "hello" }]))
      .resolves.toEqual({ answer: "ok" });
    const [, request] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(request.body as string).model).toBe("nvidia/nemotron-3.5-lightning-30b-a3b");
    expect(JSON.parse(request.body as string).chat_template_kwargs).toEqual({ enable_thinking: false });
  });

  it("accepts fenced JSON returned by NVIDIA", async () => {
    process.env["NVIDIA_API_KEY"] = "test-key";
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: "```json\n{\"answer\":\"complete\"}\n```" } }],
    }), { status: 200 }));

    await expect(nvidiaChat<{ answer: string }>([
      { role: "system", content: 'Respond with {"answer": "string"}.' },
      { role: "user", content: "Explain this clearly." },
    ])).resolves.toEqual({ answer: "complete" });
  });

  it("wraps a natural-language Mentor response without exposing internal reasoning", async () => {
    process.env["NVIDIA_API_KEY"] = "test-key";
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{
        message: {
          content: "The authentication middleware validates the token before the request reaches the route.",
          reasoning_content: "private reasoning",
        },
      }],
    }), { status: 200 }));

    await expect(nvidiaChat<{ answer: string }>([
      { role: "system", content: 'Respond with {"answer": "string"}.' },
      { role: "user", content: "What does authentication do?" },
    ])).resolves.toEqual({
      answer: "The authentication middleware validates the token before the request reaches the route.",
      evidence: [],
      diagram: null,
    });
  });

  it("accepts plain-text mentor responses when the structured envelope is omitted", async () => {
    process.env["NVIDIA_API_KEY"] = "test-key";
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: "## Architecture\n\nThe client communicates with the API." } }],
    }), { status: 200 }));

    await expect(nvidiaChat<{ answer: string }>(
      [{ role: "user", content: "Explain the architecture." }],
      { responseFormat: "mentor" },
    )).resolves.toEqual({
      answer: "## Architecture\n\nThe client communicates with the API.",
      evidence: [],
      diagram: null,
    });
  });

  it("rejects reasoning-only responses without exposing reasoning content", async () => {
    process.env["NVIDIA_API_KEY"] = "test-key";
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ finish_reason: "stop", message: { content: null, reasoning_content: "private reasoning" } }],
    }), { status: 200 }));

    const error = await nvidiaChat([{ role: "user", content: "hello" }]).catch((value: unknown) => value);
    expect(error).toMatchObject({ kind: "invalid_response" });
    expect(error).not.toHaveProperty("message", expect.stringContaining("private reasoning"));
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("rejects incomplete generations that hit the output limit", async () => {
    process.env["NVIDIA_API_KEY"] = "test-key";
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ finish_reason: "length", message: { content: null, reasoning_content: "private reasoning" } }],
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ finish_reason: "length", message: { content: null, reasoning_content: "private reasoning" } }],
      }), { status: 200 }));

    await expect(nvidiaChat([{ role: "user", content: "hello" }])).rejects.toMatchObject({
      kind: "invalid_response",
    });
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it("uses AI_API_KEY, hosted base URL, and AI_MODEL for NVIDIA", async () => {
    process.env["AI_PROVIDER"] = "nvidia";
    process.env["AI_API_KEY"] = "test-ai-key";
    process.env["AI_BASE_URL"] = "https://integrate.api.nvidia.com/v1";
    process.env["AI_MODEL"] = "nvidia/llama-3.1-nemotron-70b-instruct";
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: '{"answer":"ok"}' } }],
    }), { status: 200 }));

    await expect(nvidiaChat<{ answer: string }>([{ role: "user", content: "hello" }]))
      .resolves.toEqual({ answer: "ok" });
    const [url, request] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://integrate.api.nvidia.com/v1/chat/completions");
    expect((request.headers as Record<string, string>).Authorization).toMatch(/^Bearer /);
    expect(JSON.parse(request.body as string).model).toBe("nvidia/llama-3.1-nemotron-70b-instruct");
  });

  it("uses the local FreeLLMAPI OpenAI-compatible gateway configuration", async () => {
    process.env["AI_PROVIDER"] = "freellmapi";
    process.env["AI_API_KEY"] = "gateway-key";
    process.env["AI_BASE_URL"] = "http://127.0.0.1:31415/v1";
    process.env["AI_MODEL"] = "nvidia/nemotron-3-ultra-550b-a55b:free";
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: '{"answer":"ok"}' } }],
    }), { status: 200 }));

    await expect(nvidiaChat<{ answer: string }>([{ role: "user", content: "hello" }]))
      .resolves.toEqual({ answer: "ok" });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "http://127.0.0.1:31415/v1/chat/completions",
      expect.objectContaining({
        body: expect.stringContaining('"model":"nvidia/nemotron-3-ultra-550b-a55b:free"'),
      }),
    );
  });

  it("rejects a remote HTTP FreeLLMAPI endpoint", async () => {
    process.env["AI_PROVIDER"] = "freellmapi";
    process.env["AI_API_KEY"] = "gateway-key";
    process.env["AI_BASE_URL"] = "http://example.test/v1";
    await expect(nvidiaChat([{ role: "user", content: "hello" }])).rejects.toMatchObject({
      kind: "configuration",
    });
  });

  it.each([401, 403, 404, 400])("does not retry non-transient HTTP %s", async (status) => {
    process.env["NVIDIA_API_KEY"] = "test-key";
    globalThis.fetch = vi.fn().mockResolvedValue(new Response("{}", { status }));
    await expect(nvidiaChat([{ role: "user", content: "hello" }])).rejects.toMatchObject({ statusCode: status });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("does not duplicate a transient 503 request", async () => {
    process.env["NVIDIA_API_KEY"] = "test-key";
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce(new Response("{}", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: { content: '{"answer":"ok"}' } }],
      }), { status: 200 }));
    await expect(nvidiaChat<{ answer: string }>([{ role: "user", content: "hello" }])).rejects.toMatchObject({
      statusCode: 503,
    });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("rejects oversized input before making a request", async () => {
    process.env["NVIDIA_API_KEY"] = "test-key";
    globalThis.fetch = vi.fn();
    await expect(nvidiaChat([{ role: "user", content: "x".repeat(16_001) }])).rejects.toMatchObject({
      kind: "invalid_request",
    });

    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
