import type { ChatMessage, ChatOptions } from "./aiTypes.js";
import { createCompatibleChat } from "./openAiCompatibleService.js";

const DEFAULT_BASE_URL = "https://api.groq.com/openai/v1";
const DEFAULT_MODEL = "llama-3.1-8b-instant";

export function isGroqConfigured(): boolean {
  return Boolean(process.env["GROQ_API_KEY"]);
}

export async function groqChat<T = unknown>(
  messages: ChatMessage[],
  opts?: ChatOptions,
): Promise<T> {
  const config = {
    provider: "groq",
    baseUrl: process.env["GROQ_BASE_URL"] ?? DEFAULT_BASE_URL,
    model: process.env["GROQ_MODEL"] ?? DEFAULT_MODEL,
    requiresApiKey: true,
    ...(process.env["GROQ_API_KEY"] ? { apiKey: process.env["GROQ_API_KEY"] } : {}),
  };
  return createCompatibleChat(config)<T>(messages, opts);
}
