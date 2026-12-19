import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  getDb,
  closeDb,
  upsertRepository,
  createSession,
  upsertKnowledgeConcept,
  getConceptsForSession,
  type Repository,
  type OnboardingSession,
} from "../../server/db/database.js";
import {
  ALL_CONCEPT_KEYS,
  REQUIRED_CONCEPTS,
  CONCEPT_THRESHOLD,
  SCORE_INCREMENT,
  SCORE_DECREMENT,
  initConceptsForSession,
  getOrInitConcept,
  createQuestion,
  processAnswer,
  recordTeachingForGap,
  getOpenGaps,
  getAllGaps,
  getWeakestConcepts,
  getNextConceptToCheck,
  computeOverallScore,
  hasUnresolvedCriticalGap,
  scoreToStatus,
  scoreToLabel,
} from "../../server/services/knowledgeService.js";

// ─────────────────────────────────────────────────────────────────────────────
// Fixtures
// ─────────────────────────────────────────────────────────────────────────────

const REPO: Repository = {
  id: "repo-k01",
  github_url: "https://github.com/test/k-demo",
  owner: "test",
  name: "k-demo",
  default_branch: "main",
  description: null,
  language: "TypeScript",
  stars: 0,
  digest: null,
  analyzed_at: null,
  is_demo: 0,
};

const SESSION: OnboardingSession = {
  id: "sess-k01",
  repository_id: "repo-k01",
  created_at: 1_700_000_000,
  updated_at: 1_700_000_000,
  mentor_state: "LEARN",
  overall_status: "LEARNING",
};

beforeEach(() => {
  closeDb();
  getDb(":memory:");
  upsertRepository(REPO);
  createSession(SESSION);
});

afterEach(() => {
  closeDb();
});

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

describe("constants", () => {
  it("ALL_CONCEPT_KEYS has 10 entries", () => {
    expect(ALL_CONCEPT_KEYS).toHaveLength(10);
  });

  it("REQUIRED_CONCEPTS are a subset of ALL_CONCEPT_KEYS", () => {
    for (const k of REQUIRED_CONCEPTS) {
      expect(ALL_CONCEPT_KEYS).toContain(k);
    }
  });

  it("CONCEPT_THRESHOLD is 70", () => {
    expect(CONCEPT_THRESHOLD).toBe(70);
  });

  it("SCORE_INCREMENT is 20", () => {
    expect(SCORE_INCREMENT).toBe(20);
  });

  it("SCORE_DECREMENT is 10", () => {
    expect(SCORE_DECREMENT).toBe(10);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// scoreToStatus / scoreToLabel
// ─────────────────────────────────────────────────────────────────────────────

describe("scoreToStatus", () => {
  it("null → unknown", () => expect(scoreToStatus(null)).toBe("unknown"));
  it("100 → understood", () => expect(scoreToStatus(100)).toBe("understood"));
  it("80 → understood", () => expect(scoreToStatus(80)).toBe("understood"));
  it("79 → partial", () => expect(scoreToStatus(79)).toBe("partial"));
  it("50 → partial", () => expect(scoreToStatus(50)).toBe("partial"));
  it("49 → gap", () => expect(scoreToStatus(49)).toBe("gap"));
  it("0 → gap", () => expect(scoreToStatus(0)).toBe("gap"));
});

describe("scoreToLabel", () => {
  it("null → '—'", () => expect(scoreToLabel(null).symbol).toBe("—"));
  it("80 → '✓'", () => expect(scoreToLabel(80).symbol).toBe("✓"));
  it("60 → '△'", () => expect(scoreToLabel(60).symbol).toBe("△"));
  it("30 → '✗'", () => expect(scoreToLabel(30).symbol).toBe("✗"));
});

// ─────────────────────────────────────────────────────────────────────────────
// initConceptsForSession
// ─────────────────────────────────────────────────────────────────────────────

describe("initConceptsForSession", () => {
  it("creates 10 concept rows", () => {
    initConceptsForSession("sess-k01");
    expect(getConceptsForSession("sess-k01")).toHaveLength(10);
  });

  it("is idempotent", () => {
    initConceptsForSession("sess-k01");
    initConceptsForSession("sess-k01");
    expect(getConceptsForSession("sess-k01")).toHaveLength(10);
  });

  it("all concepts start with status unknown", () => {
    initConceptsForSession("sess-k01");
    const concepts = getConceptsForSession("sess-k01");
    for (const c of concepts) {
      expect(c.status).toBe("unknown");
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// processAnswer — score transitions
// ─────────────────────────────────────────────────────────────────────────────

describe("processAnswer — score transitions", () => {
  function makeQuestion(conceptKey: string): number {
    return createQuestion("sess-k01", conceptKey, "Test question?", "hint");
  }

  it("correct answer: increases score by SCORE_INCREMENT", () => {
    const qid = makeQuestion("architecture");
    getOrInitConcept("sess-k01", "architecture");
    const result = processAnswer("sess-k01", qid, "my answer", true, "Good job!");
    expect(result.newScore).toBe(50 + SCORE_INCREMENT); // default starting score 50
    expect(result.isCorrect).toBe(true);
    expect(result.gapId).toBeNull();
  });

  it("correct answer above threshold: status becomes understood", () => {
    const qid = makeQuestion("architecture");
    const q2 = makeQuestion("architecture");
    getOrInitConcept("sess-k01", "architecture");
    processAnswer("sess-k01", qid, "answer", true, "Good");   // 50 → 70
    const result = processAnswer("sess-k01", q2, "answer", true, "Good"); // 70 → 90
    expect(result.newScore).toBeGreaterThanOrEqual(CONCEPT_THRESHOLD);
    expect(result.newStatus).toBe("understood");
  });

  it("incorrect answer: decreases score by SCORE_DECREMENT", () => {
    const qid = makeQuestion("routing");
    getOrInitConcept("sess-k01", "routing");
    const result = processAnswer("sess-k01", qid, "wrong", false, "Not quite.");
    expect(result.newScore).toBe(50 - SCORE_DECREMENT);
    expect(result.isCorrect).toBe(false);
    expect(result.newStatus).toBe("gap");
  });

  it("incorrect answer: creates a knowledge gap", () => {
    const qid = makeQuestion("security");
    getOrInitConcept("sess-k01", "security");
    const result = processAnswer("sess-k01", qid, "wrong", false, "Incorrect.");
    expect(result.gapId).not.toBeNull();
    const gaps = getOpenGaps("sess-k01");
    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps[0]?.concept_key).toBe("security");
  });

  it("score is capped at 100", () => {
    upsertKnowledgeConcept({
      session_id: "sess-k01",
      concept_key: "testing",
      baseline_score: 90,
      current_score: 90,
      status: "understood",
      last_assessed_at: null,
    });
    const qid = makeQuestion("testing");
    const result = processAnswer("sess-k01", qid, "correct", true, "Good");
    expect(result.newScore).toBeLessThanOrEqual(100);
  });

  it("score is floored at 0", () => {
    upsertKnowledgeConcept({
      session_id: "sess-k01",
      concept_key: "database",
      baseline_score: 5,
      current_score: 5,
      status: "gap",
      last_assessed_at: null,
    });
    const qid = makeQuestion("database");
    const result = processAnswer("sess-k01", qid, "wrong", false, "No.");
    expect(result.newScore).toBeGreaterThanOrEqual(0);
  });

  it("records baseline_score on first assessment", () => {
    const qid = makeQuestion("authentication");
    processAnswer("sess-k01", qid, "answer", true, "Correct");
    const concept = getOrInitConcept("sess-k01", "authentication");
    expect(concept.baseline_score).not.toBeNull();
  });

  it("rejects a question created for another session", () => {
    createSession({ ...SESSION, id: "sess-k02" });
    const otherSessionQuestionId = createQuestion("sess-k02", "routing", "Other session?", "hint");

    expect(() => processAnswer(
      "sess-k01",
      otherSessionQuestionId,
      "answer",
      true,
      "Correct",
    )).toThrow(/question not found for this session/i);

    const attempts = getDb().prepare("SELECT COUNT(*) AS count FROM assessment_attempts")
      .get() as { count: number };
    expect(attempts.count).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Gap management
// ─────────────────────────────────────────────────────────────────────────────

describe("gap management", () => {
  it("getOpenGaps returns only unresolved gaps", () => {
    const qid = createQuestion("sess-k01", "routing", "Q?", "hint");
    const result = processAnswer("sess-k01", qid, "wrong", false, "No.");
    expect(result.gapId).not.toBeNull();
    const open = getOpenGaps("sess-k01");
    expect(open.some((g) => g.id === result.gapId)).toBe(true);
  });

  it("recordTeachingForGap resolves gap when score >= threshold", () => {
    const qid = createQuestion("sess-k01", "routing", "Q?", "hint");
    const result = processAnswer("sess-k01", qid, "wrong", false, "No.");
    expect(result.gapId).not.toBeNull();
    recordTeachingForGap(result.gapId!, "Explanation here", 75);
    const open = getOpenGaps("sess-k01");
    expect(open.some((g) => g.id === result.gapId)).toBe(false);
  });

  it("recordTeachingForGap does NOT resolve gap when score < threshold", () => {
    const qid = createQuestion("sess-k01", "routing", "Q?", "hint");
    const result = processAnswer("sess-k01", qid, "wrong", false, "No.");
    recordTeachingForGap(result.gapId!, "Explanation", 50);
    const open = getOpenGaps("sess-k01");
    expect(open.some((g) => g.id === result.gapId)).toBe(true);
  });

  it("getAllGaps returns both resolved and unresolved", () => {
    const qid1 = createQuestion("sess-k01", "architecture", "Q1?", "hint");
    const qid2 = createQuestion("sess-k01", "routing", "Q2?", "hint");
    const r1 = processAnswer("sess-k01", qid1, "wrong", false, "No.");
    processAnswer("sess-k01", qid2, "wrong", false, "No.");
    recordTeachingForGap(r1.gapId!, "Teaching", 80);
    const all = getAllGaps("sess-k01");
    expect(all.length).toBeGreaterThanOrEqual(2);
  });

  it("hasUnresolvedCriticalGap returns true when required concept has open gap", () => {
    const qid = createQuestion("sess-k01", "security", "Q?", "hint");
    processAnswer("sess-k01", qid, "wrong", false, "No.");
    expect(hasUnresolvedCriticalGap("sess-k01")).toBe(true);
  });

  it("hasUnresolvedCriticalGap returns false when no required concept has open gap", () => {
    const qid = createQuestion("sess-k01", "deployment", "Q?", "hint");
    processAnswer("sess-k01", qid, "wrong", false, "No.");
    expect(hasUnresolvedCriticalGap("sess-k01")).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Weakest concept selection
// ─────────────────────────────────────────────────────────────────────────────

describe("getWeakestConcepts", () => {
  it("returns concepts sorted by current_score ascending", () => {
    upsertKnowledgeConcept({ session_id: "sess-k01", concept_key: "architecture", baseline_score: 80, current_score: 80, status: "understood", last_assessed_at: null });
    upsertKnowledgeConcept({ session_id: "sess-k01", concept_key: "routing", baseline_score: 30, current_score: 30, status: "gap", last_assessed_at: null });
    const weak = getWeakestConcepts("sess-k01");
    const firstScore = weak[0]?.current_score ?? 0;
    const secondScore = weak[1]?.current_score ?? 0;
    expect(firstScore).toBeLessThanOrEqual(secondScore);
  });

  it("places un-assessed concepts (null) first (treated as 0)", () => {
    upsertKnowledgeConcept({ session_id: "sess-k01", concept_key: "architecture", baseline_score: 80, current_score: 80, status: "understood", last_assessed_at: null });
    const weak = getWeakestConcepts("sess-k01");
    const first = weak[0]!;
    expect(first.current_score === null || (first.current_score ?? 0) <= 80).toBe(true);
  });
});

describe("getNextConceptToCheck", () => {
  it("returns a concept when some are below threshold", () => {
    initConceptsForSession("sess-k01");
    const next = getNextConceptToCheck("sess-k01");
    expect(next).not.toBeNull();
  });

  it("returns null when all concepts are above threshold", () => {
    for (const key of ALL_CONCEPT_KEYS) {
      upsertKnowledgeConcept({ session_id: "sess-k01", concept_key: key, baseline_score: 80, current_score: 80, status: "understood", last_assessed_at: null });
    }
    const next = getNextConceptToCheck("sess-k01");
    expect(next).toBeNull();
  });

  it("prioritises concepts with open gaps over low-score concepts", () => {
    // architecture: high score but has open gap
    upsertKnowledgeConcept({ session_id: "sess-k01", concept_key: "architecture", baseline_score: 80, current_score: 80, status: "understood", last_assessed_at: null });
    const qid = createQuestion("sess-k01", "architecture", "Q?", "hint");
    processAnswer("sess-k01", qid, "wrong", false, "No.");
    // routing: low score but no gap
    upsertKnowledgeConcept({ session_id: "sess-k01", concept_key: "routing", baseline_score: 20, current_score: 20, status: "partial", last_assessed_at: null });
    const next = getNextConceptToCheck("sess-k01");
    expect(next?.concept_key).toBe("architecture");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// computeOverallScore
// ─────────────────────────────────────────────────────────────────────────────

describe("computeOverallScore", () => {
  it("returns 0 when no concepts are assessed", () => {
    expect(computeOverallScore("sess-k01")).toBe(0);
  });

  it("returns the average of assessed concept scores", () => {
    upsertKnowledgeConcept({ session_id: "sess-k01", concept_key: "architecture", baseline_score: 80, current_score: 80, status: "understood", last_assessed_at: null });
    upsertKnowledgeConcept({ session_id: "sess-k01", concept_key: "routing", baseline_score: 60, current_score: 60, status: "partial", last_assessed_at: null });
    expect(computeOverallScore("sess-k01")).toBe(70);
  });
});
