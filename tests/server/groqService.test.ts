import { afterEach, describe, expect, it, vi } from "vitest";
import { groqChat } from "../../server/services/groqService.js";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete process.env["GROQ_API_KEY"];
  delete process.env["GROQ_BASE_URL"];
  delete process.env["GROQ_MODEL"];
});

describe("groqService mentor response handling", () => {
  it("extracts a structured assistant answer from the OpenAI-compatible response", async () => {
    process.env["GROQ_API_KEY"] = "test-key";
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{
        message: {
          content: JSON.stringify({
            answer: "## Architecture\n\nThe client calls the server API.",
            sources: [],
            diagram: null,
          }),
        },
      }],
    }), { status: 200 }));

    await expect(groqChat<{ answer: string }>(
      [{ role: "user", content: "Explain the architecture." }],
      { responseFormat: "mentor" },
    )).resolves.toEqual({
      answer: "## Architecture\n\nThe client calls the server API.",
      sources: [],
      diagram: null,
    });
  });

  it("keeps a plain Markdown completion available to the shared Mentor normalizer", async () => {
    process.env["GROQ_API_KEY"] = "test-key";
    const markdown = "A quick answer.\n\n- One\n- Two";
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: markdown } }],
    }), { status: 200 }));

    await expect(groqChat<{ answer: string }>(
      [{ role: "user", content: "Say hello." }],
      { responseFormat: "mentor" },
    )).resolves.toEqual({
      answer: markdown,
      evidence: [],
      diagram: null,
    });
  });
});
