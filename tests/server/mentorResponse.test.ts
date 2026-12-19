import { describe, expect, it } from "vitest";
import { parseMentorEnvelope } from "../../shared/src/mentorResponse.js";

describe("parseMentorEnvelope", () => {
  it("extracts the answer and metadata from a structured response", () => {
    expect(parseMentorEnvelope(JSON.stringify({
      answer: "## Architecture\n\nThe client calls the API.",
      sources: [{ file: "client.ts", reason: "Request entry point" }],
      diagram: null,
    }))).toEqual({
      answer: "## Architecture\n\nThe client calls the API.",
      sources: [{ file: "client.ts", reason: "Request entry point" }],
      diagram: null,
    });
  });

  it.each(["response", "content", "text"])("extracts the %s field from nested provider output", (key) => {
    expect(parseMentorEnvelope(JSON.stringify({
      response: { [key]: "A concise answer." },
    }))).toEqual({ answer: "A concise answer." });
  });

  it("parses a JSON property fragment without requiring object braces", () => {
    expect(parseMentorEnvelope('"answer": "## Overview\\n\\nThe API is ready."'))
      .toEqual({ answer: "## Overview\n\nThe API is ready." });
  });

  it("leaves ordinary Markdown and fenced JSON examples intact", () => {
    const markdown = 'Example: `{"answer":"literal"}`';
    const code = '```json\n{"answer":"literal"}\n```';

    expect(parseMentorEnvelope(markdown)).toBeNull();
    expect(parseMentorEnvelope(code)).toBeNull();
  });
});
