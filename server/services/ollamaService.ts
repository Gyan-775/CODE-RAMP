import type { ChatMessage, ChatOptions } from "./aiTypes.js";
import { createCompatibleChat } from "./openAiCompatibleService.js";

const DEFAULT_BASE_URL = "http://localhost:11434/v1";
const DEFAULT_MODEL = "llama3.2:3b";

export function isOllamaConfigured(): boolean {
  return Boolean(process.env["OLLAMA_MODEL"]);
}

export async function ollamaChat<T = unknown>(
  messages: ChatMessage[],
  opts?: ChatOptions,
): Promise<T> {
  return createCompatibleChat({
    provider: "ollama",
    baseUrl: process.env["OLLAMA_BASE_URL"] ?? DEFAULT_BASE_URL,
    model: process.env["OLLAMA_MODEL"] ?? DEFAULT_MODEL,
    requiresApiKey: false,
  })<T>(messages, opts);
}
