import { describe, it, expect } from "vitest";
import {
  buildArchitecturePrompt,
  buildImportantFilesPrompt,
  buildSetupPrompt,
  buildMentorReplyPrompt,
  buildKnowledgeQuestionPrompt,
  buildAnswerEvaluationPrompt,
  buildContributionTaskPrompt,
  buildSecurityExplanationPrompt,
  SCHEMAS,
  TOKEN_BUDGETS,
} from "../../server/services/promptLibrary.js";

// ─────────────────────────────────────────────────────────────────────────────
// Shared test digest
// ─────────────────────────────────────────────────────────────────────────────

const SAMPLE_DIGEST = `REPOSITORY: https://github.com/test/demo
Language: TypeScript

IMPORTANT FILES:
  src/index.ts [entry_point] — Application entry point
  package.json [config] — Configuration file

FILE TREE (first 100 files):
  src/index.ts
  src/routes/userRoutes.ts
  package.json
  tests/user.test.ts`;

// ─────────────────────────────────────────────────────────────────────────────
// Shared assertions: every prompt must include grounding rules and a schema
// ─────────────────────────────────────────────────────────────────────────────

function assertGroundingRules(messages: ReturnType<typeof buildArchitecturePrompt>): void {
  const systemMsg = messages.find((m) => m.role === "system");
  expect(systemMsg, "must have a system message").toBeDefined();
  const sysContent = typeof systemMsg?.content === "string" ? systemMsg.content : "";
  // Must contain the grounding instruction
  expect(sysContent).toContain("Answer ONLY from the provided repository context");
  // Must instruct model to admit uncertainty
  expect(sysContent).toContain("say so explicitly");
  // Must require JSON-only output
  expect(sysContent).toContain("valid JSON object");
  // Must include a schema
  expect(sysContent).toContain("{");
}

function assertRepoContextInUserMessage(
  messages: ReturnType<typeof buildArchitecturePrompt>,
  digest: string,
): void {
  const userMsg = messages.find((m) => m.role === "user");
  expect(userMsg).toBeDefined();
  const content = userMsg?.content;
  if (Array.isArray(content)) {
    const textPart = content.find((c) => c.type === "text");
    expect(textPart?.text).toContain(digest.slice(0, 20));
  } else {
    expect(content).toContain(digest.slice(0, 20));
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// TOKEN_BUDGETS
// ─────────────────────────────────────────────────────────────────────────────

describe("TOKEN_BUDGETS", () => {
  it("has all 8 expected keys", () => {
    expect(Object.keys(TOKEN_BUDGETS)).toEqual(
      expect.arrayContaining([
        "architecture",
        "importantFiles",
        "setup",
        "mentorReply",
        "knowledgeQuestion",
        "answerEvaluation",
        "contributionTask",
        "securityExplanation",
      ]),
    );
  });

  it("architecture budget is 1024", () => {
    expect(TOKEN_BUDGETS.architecture).toBe(1024);
  });

  it("mentorReply budget is 1024", () => {
    expect(TOKEN_BUDGETS.mentorReply).toBe(1024);
  });

  it("knowledgeQuestion budget is 512", () => {
    expect(TOKEN_BUDGETS.knowledgeQuestion).toBe(512);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SCHEMAS
// ─────────────────────────────────────────────────────────────────────────────

describe("SCHEMAS", () => {
  it("architecture schema includes diagram field", () => {
    expect(SCHEMAS.architecture).toContain("diagram");
  });

  it("mentorReply schema includes sources and diagram", () => {
    expect(SCHEMAS.mentorReply).toContain("sources");
    expect(SCHEMAS.mentorReply).toContain("diagram");
  });

  it("contributionTask schema includes blast_radius_justification", () => {
    expect(SCHEMAS.contributionTask).toContain("blast_radius_justification");
  });

  it("knowledgeQuestion schema includes correct_answer_hint", () => {
    expect(SCHEMAS.knowledgeQuestion).toContain("correct_answer_hint");
  });

  it("answerEvaluation schema includes misconception and score_delta", () => {
    expect(SCHEMAS.answerEvaluation).toContain("misconception");
    expect(SCHEMAS.answerEvaluation).toContain("score_delta");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// buildArchitecturePrompt
// ─────────────────────────────────────────────────────────────────────────────

describe("buildArchitecturePrompt", () => {
  it("returns an array of messages", () => {
    const msgs = buildArchitecturePrompt(SAMPLE_DIGEST);
    expect(Array.isArray(msgs)).toBe(true);
    expect(msgs.length).toBeGreaterThanOrEqual(2);
  });

  it("contains grounding rules and schema in system message", () => {
    assertGroundingRules(buildArchitecturePrompt(SAMPLE_DIGEST));
  });

  it("includes the repo digest in the user message", () => {
    assertRepoContextInUserMessage(buildArchitecturePrompt(SAMPLE_DIGEST), SAMPLE_DIGEST);
  });

  it("system message includes the architecture schema", () => {
    const msgs = buildArchitecturePrompt(SAMPLE_DIGEST);
    const sys = msgs.find((m) => m.role === "system");
    expect(typeof sys?.content === "string" ? sys.content : "").toContain("layers");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// buildImportantFilesPrompt
// ─────────────────────────────────────────────────────────────────────────────

describe("buildImportantFilesPrompt", () => {
  it("contains grounding rules and schema", () => {
    assertGroundingRules(buildImportantFilesPrompt(SAMPLE_DIGEST));
  });

  it("includes FILE TREE grounding instruction", () => {
    const msgs = buildImportantFilesPrompt(SAMPLE_DIGEST);
    const userMsg = msgs.find((m) => m.role === "user");
    const text = Array.isArray(userMsg?.content)
      ? userMsg?.content[0]?.text ?? ""
      : "";
    expect(text).toContain("FILE TREE");
  });

  it("includes the repo digest", () => {
    assertRepoContextInUserMessage(buildImportantFilesPrompt(SAMPLE_DIGEST), SAMPLE_DIGEST);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// buildSetupPrompt
// ─────────────────────────────────────────────────────────────────────────────

describe("buildSetupPrompt", () => {
  it("contains grounding rules and schema", () => {
    assertGroundingRules(buildSetupPrompt(SAMPLE_DIGEST));
  });

  it("system message includes setup schema with steps/command fields", () => {
    const msgs = buildSetupPrompt(SAMPLE_DIGEST);
    const sys = msgs.find((m) => m.role === "system");
    const content = typeof sys?.content === "string" ? sys.content : "";
    expect(content).toContain("steps");
    expect(content).toContain("command");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// buildMentorReplyPrompt
// ─────────────────────────────────────────────────────────────────────────────

describe("buildMentorReplyPrompt", () => {
  it("supports friendly general conversation while grounding repository claims", () => {
    const messages = buildMentorReplyPrompt(SAMPLE_DIGEST, "What does the auth middleware do?");
    const system = messages.find((message) => message.role === "system");
    const content = typeof system?.content === "string" ? system.content : "";

    expect(content).toContain("friendly, knowledgeable AI assistant");
    expect(content).toContain("general knowledge");
    expect(content).toContain("career and productivity");
    expect(content).toContain("For repository-specific questions");
    expect(content).toContain("be clear when uncertain");
    expect(content).toContain("valid JSON object");
    expect(content).toContain("FILE TREE");
    expect(content).not.toContain("Answer ONLY from the provided repository context");
  });

  it("includes the developer's question in the user message", () => {
    const question = "How does the request flow work?";
    const msgs = buildMentorReplyPrompt(SAMPLE_DIGEST, question);
    const userMsg = msgs.find((m) => m.role === "user");
    const text = Array.isArray(userMsg?.content)
      ? userMsg?.content[0]?.text ?? ""
      : userMsg?.content ?? "";
    expect(text).toContain(question);
  });

  it("mentions LEARN mode in the system message", () => {
    const msgs = buildMentorReplyPrompt(SAMPLE_DIGEST, "question");
    const sys = msgs.find((m) => m.role === "system");
    const content = typeof sys?.content === "string" ? sys.content : "";
    expect(content).toContain("LEARN mode");
  });

  it("includes history messages between system and final user message", () => {
    const history: Parameters<typeof buildMentorReplyPrompt>[2] = [
      { role: "user", content: "previous question" },
      { role: "assistant", content: "previous answer" },
    ];
    const msgs = buildMentorReplyPrompt(SAMPLE_DIGEST, "new question", history);
    // system + 2 history + user = 4
    expect(msgs.length).toBe(4);
    expect(msgs[1]?.role).toBe("user");
    expect(msgs[2]?.role).toBe("assistant");
  });

  it("system message instructs model to reference only FILE TREE files", () => {
    const msgs = buildMentorReplyPrompt(SAMPLE_DIGEST, "question");
    const sys = msgs.find((m) => m.role === "system");
    const content = typeof sys?.content === "string" ? sys.content : "";
    expect(content).toContain("FILE TREE");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// buildKnowledgeQuestionPrompt
// ─────────────────────────────────────────────────────────────────────────────

describe("buildKnowledgeQuestionPrompt", () => {
  it("contains grounding rules and schema", () => {
    assertGroundingRules(buildKnowledgeQuestionPrompt(SAMPLE_DIGEST, "architecture"));
  });

  it("includes the concept key in the user message", () => {
    const msgs = buildKnowledgeQuestionPrompt(SAMPLE_DIGEST, "routing");
    const userMsg = msgs.find((m) => m.role === "user");
    const text = Array.isArray(userMsg?.content)
      ? userMsg?.content[0]?.text ?? ""
      : "";
    expect(text).toContain("routing");
  });

  it("instructs model not to ask generic questions", () => {
    const msgs = buildKnowledgeQuestionPrompt(SAMPLE_DIGEST, "routing");
    const userMsg = msgs.find((m) => m.role === "user");
    const text = Array.isArray(userMsg?.content)
      ? userMsg?.content[0]?.text ?? ""
      : "";
    expect(text).toContain("specific codebase");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// buildAnswerEvaluationPrompt
// ─────────────────────────────────────────────────────────────────────────────

describe("buildAnswerEvaluationPrompt", () => {
  it("contains grounding rules and schema", () => {
    assertGroundingRules(
      buildAnswerEvaluationPrompt(SAMPLE_DIGEST, "Q?", "hint", "answer"),
    );
  });

  it("includes question, hint, and developer answer in user message", () => {
    const msgs = buildAnswerEvaluationPrompt(
      SAMPLE_DIGEST,
      "What does authMiddleware do?",
      "validates JWT token",
      "It checks the auth header",
    );
    const userMsg = msgs.find((m) => m.role === "user");
    const text = Array.isArray(userMsg?.content)
      ? userMsg?.content[0]?.text ?? ""
      : "";
    expect(text).toContain("authMiddleware");
    expect(text).toContain("validates JWT token");
    expect(text).toContain("checks the auth header");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// buildContributionTaskPrompt
// ─────────────────────────────────────────────────────────────────────────────

describe("buildContributionTaskPrompt", () => {
  it("contains grounding rules and schema", () => {
    assertGroundingRules(
      buildContributionTaskPrompt(SAMPLE_DIGEST, { architecture: 80, routing: 70 }),
    );
  });

  it("includes concept scores in the user message", () => {
    const scores = { architecture: 85, routing: 65 };
    const msgs = buildContributionTaskPrompt(SAMPLE_DIGEST, scores);
    const userMsg = msgs.find((m) => m.role === "user");
    const text = Array.isArray(userMsg?.content)
      ? userMsg?.content[0]?.text ?? ""
      : "";
    expect(text).toContain("architecture: 85/100");
    expect(text).toContain("routing: 65/100");
  });

  it("instructs model not to generate generic tasks", () => {
    const msgs = buildContributionTaskPrompt(SAMPLE_DIGEST, {});
    const userMsg = msgs.find((m) => m.role === "user");
    const text = Array.isArray(userMsg?.content)
      ? userMsg?.content[0]?.text ?? ""
      : "";
    expect(text).toContain("add a button");
  });

  it("requires small blast radius", () => {
    const msgs = buildContributionTaskPrompt(SAMPLE_DIGEST, {});
    const userMsg = msgs.find((m) => m.role === "user");
    const text = Array.isArray(userMsg?.content)
      ? userMsg?.content[0]?.text ?? ""
      : "";
    expect(text).toContain("blast radius");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// buildSecurityExplanationPrompt
// ─────────────────────────────────────────────────────────────────────────────

describe("buildSecurityExplanationPrompt", () => {
  it("contains grounding rules and schema", () => {
    assertGroundingRules(
      buildSecurityExplanationPrompt(
        SAMPLE_DIGEST,
        "src/config/database.ts",
        "Hard-coded credential found",
      ),
    );
  });

  it("includes file path and finding in user message", () => {
    const msgs = buildSecurityExplanationPrompt(
      SAMPLE_DIGEST,
      "src/config/database.ts",
      "Hard-coded credential found",
    );
    const userMsg = msgs.find((m) => m.role === "user");
    const text = Array.isArray(userMsg?.content)
      ? userMsg?.content[0]?.text ?? ""
      : "";
    expect(text).toContain("src/config/database.ts");
    expect(text).toContain("Hard-coded credential found");
  });

  it("asks for a knowledge-check question in the user message", () => {
    const msgs = buildSecurityExplanationPrompt(SAMPLE_DIGEST, "file.ts", "issue");
    const userMsg = msgs.find((m) => m.role === "user");
    const text = Array.isArray(userMsg?.content)
      ? userMsg?.content[0]?.text ?? ""
      : "";
    expect(text).toContain("knowledge-check question");
  });
});
