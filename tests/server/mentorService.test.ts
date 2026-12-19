import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  handleLearnMessage,
  generateCheckQuestion,
  transitionToCheck,
  transitionToLearn,
  getMentorState,
  cleanMentorText,
  LEARN_EXCHANGE_LIMIT,
} from "../../server/services/mentorService.js";
import {
  getDb,
  closeDb,
  upsertRepository,
  createSession,
  upsertKnowledgeConcept,
} from "../../server/db/database.js";
import { ALL_CONCEPT_KEYS } from "../../server/services/knowledgeService.js";

// ─────────────────────────────────────────────────────────────────────────────
// Mock watsonxService so no real AI calls are made
// ─────────────────────────────────────────────────────────────────────────────

vi.mock("../../server/services/aiProvider.js", () => ({
  chat: vi.fn().mockResolvedValue({
    answer: "The auth middleware validates the JWT token in src/middleware/authMiddleware.ts.",
    evidence: [{ file: "src/middleware/authMiddleware.ts", symbol: null, reason: "JWT validation" }],
    diagram: null,
    question: "Which file handles JWT validation in this repository?",
    concept_key: "authentication",
    correct_answer_hint: "src/middleware/authMiddleware.ts",
    difficulty: "beginner",
    is_correct: true,
    score_delta: 20,
    misconception: null,
    feedback: "Correct! The auth middleware is in authMiddleware.ts.",
  }),
}));
import { chat } from "../../server/services/aiProvider.js";

// Keep watsonxService mock for direct WatsonxError import
vi.mock("../../server/services/watsonxService.js", () => ({
  chat: vi.fn().mockResolvedValue({
    answer: "The auth middleware validates the JWT token in src/middleware/authMiddleware.ts.",
    evidence: [{ file: "src/middleware/authMiddleware.ts", symbol: null, reason: "JWT validation" }],
    diagram: null,
    question: "Which file handles JWT validation in this repository?",
    concept_key: "authentication",
    correct_answer_hint: "src/middleware/authMiddleware.ts",
    difficulty: "beginner",
    is_correct: true,
    score_delta: 20,
    misconception: null,
    feedback: "Correct! The auth middleware is in authMiddleware.ts.",
  }),
  WatsonxError: class WatsonxError extends Error {
    constructor(msg: string) { super(msg); this.name = "WatsonxError"; }
  },
}));

// ─────────────────────────────────────────────────────────────────────────────
// DB setup
// ─────────────────────────────────────────────────────────────────────────────

beforeEach(() => {
  closeDb();
  getDb(":memory:");
  upsertRepository({
    id: "repo-m01", github_url: "https://github.com/test/m-demo",
    owner: "test", name: "m-demo", default_branch: "main",
    description: null, language: "TypeScript", stars: 0,
    digest: null, analyzed_at: null, is_demo: 0,
  });
  createSession({
    id: "sess-m01", repository_id: "repo-m01",
    created_at: 1_700_000_000, updated_at: 1_700_000_000,
    mentor_state: "LEARN", overall_status: "LEARNING",
  });
});

afterEach(() => closeDb());

const DIGEST = "REPOSITORY: https://github.com/test/m-demo\nLanguage: TypeScript";

// ─────────────────────────────────────────────────────────────────────────────
// LEARN state
// ─────────────────────────────────────────────────────────────────────────────

describe("LEARN state", () => {
  it("extracts a property-only JSON answer without exposing its wrapper", () => {
    const cleaned = cleanMentorText(
      '"answer": "## Architecture Overview\\n\\nThe repository has a client and server package."',
    );
    expect(cleaned).toBe("## Architecture Overview\n\nThe repository has a client and server package.");
    expect(cleaned).not.toContain('"answer"');
  });

  it("preserves legitimate JSON examples and escaped text in Markdown", () => {
    const markdown = 'Use `{"answer":"example"}` as a sample; the literal `\\n` is two characters.';
    expect(cleanMentorText(markdown)).toBe(markdown);
    const codeBlock = '```json\n{"answer":"example"}\n```';
    expect(cleanMentorText(codeBlock)).toBe(codeBlock);
  });

  it.each([
    ["general knowledge", "What is the difference between weather and climate?", "Weather describes short-term conditions; climate is the long-term pattern."],
    ["casual conversation", "Hey, how are you?", "Doing well, thanks for asking. What would you like to chat about?"],
    ["programming", "What does a TypeScript interface do?", "An interface describes the shape of an object so TypeScript can check how it is used."],
    ["repository architecture", "How is this repository organized?", "The client handles the UI, while the server exposes the API."],
    ["long Markdown", "Explain the request flow.", "## Request flow\n\n1. The browser sends a request.\n2. **Express** validates it.\n\n```ts\napp.use(router);\n```\n\n- The route returns a response."],
  ])("returns a clean %s answer", async (_category, question, answer) => {
    vi.mocked(chat).mockResolvedValueOnce({
      answer,
      evidence: [],
      diagram: null,
    });

    const reply = await handleLearnMessage("sess-m01", question, DIGEST);
    expect(reply.content).toBe(answer);
    expect(reply.content).not.toContain('"answer"');

    const [messages, options] = vi.mocked(chat).mock.calls.at(-1) ?? [];
    expect(options).toMatchObject({ responseFormat: "mentor" });
    expect(messages?.[0]?.content).toContain("general knowledge");
  });

  it("normalizes the provider's raw answer property before persisting it", async () => {
    vi.mocked(chat).mockResolvedValueOnce({
      answer: '"answer": "## Architecture Overview\\n\\nThe client and server communicate through the API."',
      evidence: [],
      diagram: null,
    });

    const reply = await handleLearnMessage("sess-m01", "Describe the architecture.", DIGEST);
    expect(reply.content).toBe("## Architecture Overview\n\nThe client and server communicate through the API.");
  });

  it("returns a mentor reply with answer, evidence, and mentor_state=LEARN", async () => {
    const reply = await handleLearnMessage("sess-m01", "What does the auth middleware do?", DIGEST);
    expect(reply.role).toBe("assistant");
    expect(reply.mentor_state).toBe("LEARN");
    expect(typeof reply.content).toBe("string");
    expect(reply.content.length).toBeGreaterThan(0);
    expect(Array.isArray(reply.evidence)).toBe(true);
  });

  it("persists user and assistant messages to the database", async () => {
    await handleLearnMessage("sess-m01", "Hello?", DIGEST);
    const { getMessagesForSession } = await import("../../server/db/database.js");
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call
    const messages = getMessagesForSession("sess-m01") as Array<{ role: string }>;
    expect(messages.some((m) => m.role === "user")).toBe(true);
    expect(messages.some((m) => m.role === "assistant")).toBe(true);
  });

  it(`suggests CHECK transition after ${LEARN_EXCHANGE_LIMIT} exchanges`, async () => {
    let lastReply;
    for (let i = 0; i < LEARN_EXCHANGE_LIMIT; i++) {
      lastReply = await handleLearnMessage("sess-m01", `Question ${i + 1}`, DIGEST);
    }
    expect(lastReply?.suggested_transition).toBe("CHECK");
  });

  it("does not suggest CHECK transition before exchange limit", async () => {
    const reply = await handleLearnMessage("sess-m01", "First question", DIGEST);
    expect(reply.suggested_transition).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// State transitions
// ─────────────────────────────────────────────────────────────────────────────

describe("state transitions", () => {
  it("getMentorState returns LEARN initially", () => {
    expect(getMentorState("sess-m01")).toBe("LEARN");
  });

  it("transitionToCheck updates session state to CHECK", () => {
    transitionToCheck("sess-m01");
    expect(getMentorState("sess-m01")).toBe("CHECK");
  });

  it("transitionToLearn updates session state to LEARN", () => {
    transitionToCheck("sess-m01");
    transitionToLearn("sess-m01");
    expect(getMentorState("sess-m01")).toBe("LEARN");
  });

  it("getMentorState returns null for a non-existent session", () => {
    expect(getMentorState("no-such-session")).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// CHECK state — question generation
// ─────────────────────────────────────────────────────────────────────────────

describe("CHECK state — generateCheckQuestion", () => {
  it("returns a check reply with question_id, concept_key, and mentor_state=CHECK", async () => {
    // Set some concepts below threshold so there is something to check
    upsertKnowledgeConcept({
      session_id: "sess-m01", concept_key: "authentication",
      baseline_score: null, current_score: null,
      status: "unknown", last_assessed_at: null,
    });
    const reply = await generateCheckQuestion("sess-m01", DIGEST);
    expect(reply.role).toBe("assistant");
    expect(reply.mentor_state).toBe("CHECK");
    expect(typeof reply.content).toBe("string");
    expect(reply.content.length).toBeGreaterThan(0);
  });

  it("returns congratulations message when all concepts are above threshold", async () => {
    for (const key of ALL_CONCEPT_KEYS) {
      upsertKnowledgeConcept({
        session_id: "sess-m01", concept_key: key,
        baseline_score: 80, current_score: 80,
        status: "understood", last_assessed_at: null,
      });
    }
    const reply = await generateCheckQuestion("sess-m01", DIGEST);
    // question_id = -1 signals no more questions
    expect(reply.question_id).toBe(-1);
    expect(reply.content).toMatch(/ready/i);
  });
});
