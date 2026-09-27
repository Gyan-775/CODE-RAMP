/**
 * Client tests: ChatMessage component
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ChatMessage } from "../../client/src/components/ChatMessage.js";
import type { StoredMessage } from "../../client/src/types/index.js";

// Suppress mermaid errors in jsdom
vi.mock("../../client/src/components/MermaidDiagram.js", () => ({
  MermaidDiagram: ({ chart }: { chart: string }) => (
    <div data-testid="mermaid-diagram">{chart}</div>
  ),
}));

const BASE_MESSAGE: StoredMessage = {
  id: 1,
  session_id: "sess-1",
  role: "assistant",
  content: "The auth middleware validates JWTs in src/middleware/auth.ts.",
  mentor_state: "LEARN",
  evidence: null,
  diagram: null,
  created_at: Date.now(),
};

describe("ChatMessage", () => {
  it("renders assistant message content", () => {
    render(<ChatMessage message={BASE_MESSAGE} />);
    expect(screen.getByText(/auth middleware validates JWTs/)).toBeDefined();
  });

  it("renders user message with correct alignment marker", () => {
    const userMsg: StoredMessage = { ...BASE_MESSAGE, id: 2, role: "user", content: "Hello mentor" };
    render(<ChatMessage message={userMsg} />);
    expect(screen.getByText("Hello mentor")).toBeDefined();
  });

  it("has data-testid=chat-message", () => {
    render(<ChatMessage message={BASE_MESSAGE} />);
    expect(screen.getByTestId("chat-message")).toBeDefined();
  });

  it("renders evidence cards when evidence is provided", () => {
    const evidence = [
      { file: "src/middleware/auth.ts", symbol: "verifyJWT", reason: "JWT validation logic" },
    ];
    render(<ChatMessage message={BASE_MESSAGE} evidence={evidence} />);
    expect(screen.getByTestId("evidence-list")).toBeDefined();
    expect(screen.getByText("src/middleware/auth.ts")).toBeDefined();
    expect(screen.getByText("JWT validation logic")).toBeDefined();
  });

  it("does not render evidence section when evidence is empty", () => {
    render(<ChatMessage message={BASE_MESSAGE} evidence={[]} />);
    expect(screen.queryByTestId("evidence-list")).toBeNull();
  });

  it("renders Mermaid diagram placeholder when diagram is present", () => {
    const msgWithDiagram: StoredMessage = {
      ...BASE_MESSAGE,
      diagram: "graph TD\n  A --> B",
    };
    render(<ChatMessage message={msgWithDiagram} />);
    expect(screen.getByTestId("mermaid-diagram")).toBeDefined();
  });
});
