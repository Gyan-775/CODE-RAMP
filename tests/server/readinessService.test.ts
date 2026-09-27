import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  evaluateReadiness,
  generateAndSaveReadinessReport,
} from "../../server/services/readinessService.js";
import {
  getDb,
  closeDb,
  upsertRepository,
  createSession,
  upsertKnowledgeConcept,
  getReadinessReport,
} from "../../server/db/database.js";
import { ALL_CONCEPT_KEYS, REQUIRED_CONCEPTS } from "../../server/services/knowledgeService.js";

// ─────────────────────────────────────────────────────────────────────────────
// Setup
// ─────────────────────────────────────────────────────────────────────────────

beforeEach(() => {
  closeDb();
  getDb(":memory:");
  upsertRepository({
    id: "repo-r01", github_url: "https://github.com/test/r-demo",
    owner: "test", name: "r-demo", default_branch: "main",
    description: null, language: "TypeScript", stars: 0, digest: null,
    analyzed_at: null, is_demo: 0,
  });
  createSession({
    id: "sess-r01", repository_id: "repo-r01",
    created_at: 1_700_000_000, updated_at: 1_700_000_000,
    mentor_state: "LEARN", overall_status: "LEARNING",
  });
});

afterEach(() => closeDb());

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function setScores(scores: Record<string, number>): void {
  for (const [key, score] of Object.entries(scores)) {
    upsertKnowledgeConcept({
      session_id: "sess-r01",
      concept_key: key,
      baseline_score: score,
      current_score: score,
      status: score >= 70 ? "understood" : score >= 50 ? "partial" : "gap",
      last_assessed_at: Date.now(),
    });
  }
}

function setAllRequired(score: number): void {
  const all: Record<string, number> = {};
  for (const k of ALL_CONCEPT_KEYS) all[k] = score;
  setScores(all);
}

// ─────────────────────────────────────────────────────────────────────────────
// LEARNING state
// ─────────────────────────────────────────────────────────────────────────────

describe("LEARNING state", () => {
  it("overall < 60 → LEARNING", () => {
    setAllRequired(40);
    const result = evaluateReadiness("sess-r01");
    expect(result.state).toBe("LEARNING");
  });

  it("no assessed concepts → LEARNING (score 0)", () => {
    const result = evaluateReadiness("sess-r01");
    expect(result.state).toBe("LEARNING");
    expect(result.overallScore).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// NEEDS_PRACTICE state
// ─────────────────────────────────────────────────────────────────────────────

describe("NEEDS_PRACTICE state", () => {
  it("overall >= 60 but required concepts below 70 → NEEDS_PRACTICE", () => {
    setAllRequired(65); // 65 >= 60 but < 70 threshold for required concepts
    const result = evaluateReadiness("sess-r01");
    expect(result.state).toBe("NEEDS_PRACTICE");
  });

  it("all required concepts >= 70 but overall < 80 → NEEDS_PRACTICE", () => {
    // Set required to 70, non-required to 60 → overall ~67
    const scores: Record<string, number> = {};
    for (const k of REQUIRED_CONCEPTS) scores[k] = 70;
    for (const k of ALL_CONCEPT_KEYS) {
      if (!REQUIRED_CONCEPTS.includes(k as typeof REQUIRED_CONCEPTS[number])) scores[k] = 60;
    }
    setScores(scores);
    const result = evaluateReadiness("sess-r01");
    expect(result.state).toBe("NEEDS_PRACTICE");
    expect(result.overallScore).toBeLessThan(80);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// CONTRIBUTION_READY state
// ─────────────────────────────────────────────────────────────────────────────

describe("CONTRIBUTION_READY state", () => {
  it("all required >= 70, overall >= 80, no critical gaps → CONTRIBUTION_READY", () => {
    setAllRequired(85); // all >= 70, overall 85 >= 80
    const result = evaluateReadiness("sess-r01");
    expect(result.state).toBe("CONTRIBUTION_READY");
  });

  it("requiredConceptsMet is true when all required >= 70", () => {
    setAllRequired(85);
    const result = evaluateReadiness("sess-r01");
    expect(result.requiredConceptsMet).toBe(true);
  });

  it("unresolvedCriticalGaps is false when no open gaps on required concepts", () => {
    setAllRequired(85);
    const result = evaluateReadiness("sess-r01");
    expect(result.unresolvedCriticalGaps).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Exact boundary conditions
// ─────────────────────────────────────────────────────────────────────────────

describe("boundary conditions", () => {
  it("overall score exactly 80 with all required >= 70 → CONTRIBUTION_READY", () => {
    // Set all 10 to 80
    setAllRequired(80);
    const result = evaluateReadiness("sess-r01");
    expect(result.state).toBe("CONTRIBUTION_READY");
    expect(result.overallScore).toBe(80);
  });

  it("overall score 79 → NEEDS_PRACTICE even if required >= 70", () => {
    // 7 required at 70, 3 non-required at 99 → average
    const scores: Record<string, number> = {};
    for (const k of REQUIRED_CONCEPTS) scores[k] = 70;
    // 3 non-required concepts at 99 each
    let extra = 0;
    for (const k of ALL_CONCEPT_KEYS) {
      if (!(REQUIRED_CONCEPTS as string[]).includes(k) && extra < 3) {
        scores[k] = 99;
        extra++;
      }
    }
    setScores(scores);
    const result = evaluateReadiness("sess-r01");
    // 7×70 + 3×99 = 490 + 297 = 787 / 10 = 78.7 → rounds to 79
    expect(result.overallScore).toBeLessThan(80);
    expect(result.state).toBe("NEEDS_PRACTICE");
  });

  it("overall score 60 → NEEDS_PRACTICE not LEARNING", () => {
    setAllRequired(60);
    const result = evaluateReadiness("sess-r01");
    expect(result.state).not.toBe("LEARNING");
  });

  it("overall score 59 → LEARNING", () => {
    setAllRequired(59);
    const result = evaluateReadiness("sess-r01");
    expect(result.state).toBe("LEARNING");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// generateAndSaveReadinessReport
// ─────────────────────────────────────────────────────────────────────────────

describe("generateAndSaveReadinessReport", () => {
  it("returns a report with the correct state", () => {
    setAllRequired(85);
    const report = generateAndSaveReadinessReport("sess-r01");
    expect(report.state).toBe("CONTRIBUTION_READY");
    expect(report.session_id).toBe("sess-r01");
  });

  it("includes concept scores in the report", () => {
    setScores({ architecture: 80, routing: 70 });
    const report = generateAndSaveReadinessReport("sess-r01");
    expect(report.conceptScores["architecture"]).toBe(80);
    expect(report.conceptScores["routing"]).toBe(70);
  });

  it("persists the report to the database", () => {
    setAllRequired(85);
    generateAndSaveReadinessReport("sess-r01");
    const saved = getReadinessReport("sess-r01");
    expect(saved).toBeDefined();
    expect(saved?.final_state).toBe("CONTRIBUTION_READY");
  });

  it("subsequent call updates the persisted report", () => {
    setAllRequired(65);
    generateAndSaveReadinessReport("sess-r01");
    setAllRequired(85);
    const report2 = generateAndSaveReadinessReport("sess-r01");
    expect(report2.state).toBe("CONTRIBUTION_READY");
    const saved = getReadinessReport("sess-r01");
    expect(saved?.final_state).toBe("CONTRIBUTION_READY");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Contribution task validation (contributionService)
// ─────────────────────────────────────────────────────────────────────────────

describe("validateContributionTask", () => {
  it("accepts a valid task", async () => {
    const { validateContributionTask } = await import("../../server/services/contributionService.js");
    const errors = validateContributionTask({
      title: "Add input validation to user routes",
      description: "Validate request body in userController.ts using zod schemas",
      relevant_files: ["src/controllers/userController.ts"],
      blast_radius_justification: "Only affects user route validation, does not change DB schema",
      verification_steps: "Run npm test and check user routes return 400 on invalid input",
    });
    expect(errors).toHaveLength(0);
  });

  it("rejects a task with empty title", async () => {
    const { validateContributionTask } = await import("../../server/services/contributionService.js");
    const errors = validateContributionTask({ title: "" });
    expect(errors).toContain("title is required");
  });

  it("rejects a task with no relevant_files", async () => {
    const { validateContributionTask } = await import("../../server/services/contributionService.js");
    const errors = validateContributionTask({
      title: "Improve error handling",
      description: "Add try/catch blocks",
      relevant_files: [],
    });
    expect(errors).toContain("relevant_files must not be empty");
  });

  it("rejects a generic task mentioning 'add a button'", async () => {
    const { validateContributionTask } = await import("../../server/services/contributionService.js");
    const errors = validateContributionTask({
      title: "Add a button to the homepage",
      description: "Create a submit button",
      relevant_files: ["src/views/home.tsx"],
      blast_radius_justification: "Small",
      verification_steps: "Check visually",
    });
    expect(errors.some((e) => e.includes("generic"))).toBe(true);
  });
});
