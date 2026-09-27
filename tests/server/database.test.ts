import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  getDb,
  closeDb,
  upsertRepository,
  getRepository,
  getRepositoryByUrl,
  createSession,
  getSession,
  updateSessionState,
  upsertKnowledgeConcept,
  getConceptsForSession,
  insertMentorMessage,
  getMessagesForSession,
  type Repository,
  type OnboardingSession,
} from "../../server/db/database.js";

// ─────────────────────────────────────────────────────────────────────────────
// Each test gets a fresh in-memory database.
// ─────────────────────────────────────────────────────────────────────────────

beforeEach(() => {
  closeDb();          // reset singleton
  getDb(":memory:");  // open fresh in-memory DB and run schema
});

afterEach(() => {
  closeDb();
});

// ─────────────────────────────────────────────────────────────────────────────
// Fixtures
// ─────────────────────────────────────────────────────────────────────────────

const TEST_REPO: Repository = {
  id: "repo-001",
  github_url: "https://github.com/test/demo",
  owner: "test",
  name: "demo",
  default_branch: "main",
  description: "A test repository",
  language: "TypeScript",
  stars: 42,
  digest: "test digest content",
  analyzed_at: 1_700_000_000,
  is_demo: 0,
};

const TEST_SESSION: OnboardingSession = {
  id: "session-001",
  repository_id: "repo-001",
  created_at: 1_700_000_001,
  updated_at: 1_700_000_001,
  mentor_state: "LEARN",
  overall_status: "LEARNING",
};

// ─────────────────────────────────────────────────────────────────────────────
// Database initialization
// ─────────────────────────────────────────────────────────────────────────────

describe("database initialization", () => {
  it("opens without throwing", () => {
    expect(() => getDb(":memory:")).not.toThrow();
  });

  it("creates all 10 required tables", () => {
    const db = getDb(":memory:");
    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
      )
      .all() as Array<{ name: string }>;

    const tableNames = tables.map((t) => t.name);
    const expected = [
      "assessment_attempts",
      "assessment_questions",
      "contribution_tasks",
      "knowledge_concepts",
      "knowledge_gaps",
      "mentor_messages",
      "onboarding_sessions",
      "readiness_reports",
      "repositories",
      "security_findings",
    ];

    for (const name of expected) {
      expect(tableNames, `missing table: ${name}`).toContain(name);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Repository helpers
// ─────────────────────────────────────────────────────────────────────────────

describe("repository helpers", () => {
  it("inserts and reads back a repository by id", () => {
    upsertRepository(TEST_REPO);
    const found = getRepository("repo-001");
    expect(found).toBeDefined();
    expect(found?.id).toBe("repo-001");
    expect(found?.owner).toBe("test");
    expect(found?.stars).toBe(42);
  });

  it("reads back a repository by URL", () => {
    upsertRepository(TEST_REPO);
    const found = getRepositoryByUrl("https://github.com/test/demo");
    expect(found?.id).toBe("repo-001");
  });

  it("returns undefined for a missing repository", () => {
    expect(getRepository("does-not-exist")).toBeUndefined();
  });

  it("upserts without duplicate key error", () => {
    upsertRepository(TEST_REPO);
    const updated = { ...TEST_REPO, stars: 99 };
    expect(() => upsertRepository(updated)).not.toThrow();
    expect(getRepository("repo-001")?.stars).toBe(99);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Session helpers
// ─────────────────────────────────────────────────────────────────────────────

describe("session helpers", () => {
  beforeEach(() => {
    upsertRepository(TEST_REPO); // FK prerequisite
  });

  it("creates and reads back a session", () => {
    createSession(TEST_SESSION);
    const found = getSession("session-001");
    expect(found).toBeDefined();
    expect(found?.repository_id).toBe("repo-001");
    expect(found?.mentor_state).toBe("LEARN");
    expect(found?.overall_status).toBe("LEARNING");
  });

  it("returns undefined for a missing session", () => {
    expect(getSession("no-such-session")).toBeUndefined();
  });

  it("updates mentor state and overall status", () => {
    createSession(TEST_SESSION);
    updateSessionState("session-001", "CHECK", "NEEDS_PRACTICE");
    const updated = getSession("session-001");
    expect(updated?.mentor_state).toBe("CHECK");
    expect(updated?.overall_status).toBe("NEEDS_PRACTICE");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Knowledge concept helpers
// ─────────────────────────────────────────────────────────────────────────────

describe("knowledge concept helpers", () => {
  beforeEach(() => {
    upsertRepository(TEST_REPO);
    createSession(TEST_SESSION);
  });

  it("inserts a concept and reads it back", () => {
    upsertKnowledgeConcept({
      session_id: "session-001",
      concept_key: "architecture",
      baseline_score: 40,
      current_score: 40,
      status: "learning",
      last_assessed_at: null,
    });

    const concepts = getConceptsForSession("session-001");
    expect(concepts).toHaveLength(1);
    expect(concepts[0]?.concept_key).toBe("architecture");
    expect(concepts[0]?.current_score).toBe(40);
  });

  it("upserts concept without duplicate error", () => {
    upsertKnowledgeConcept({
      session_id: "session-001",
      concept_key: "architecture",
      baseline_score: 40,
      current_score: 40,
      status: "learning",
      last_assessed_at: null,
    });
    upsertKnowledgeConcept({
      session_id: "session-001",
      concept_key: "architecture",
      baseline_score: 40,
      current_score: 80,
      status: "understood",
      last_assessed_at: Date.now(),
    });

    const concepts = getConceptsForSession("session-001");
    expect(concepts).toHaveLength(1);
    expect(concepts[0]?.current_score).toBe(80);
    expect(concepts[0]?.status).toBe("understood");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Mentor message helpers
// ─────────────────────────────────────────────────────────────────────────────

describe("mentor message helpers", () => {
  beforeEach(() => {
    upsertRepository(TEST_REPO);
    createSession(TEST_SESSION);
  });

  it("inserts and retrieves messages in order", () => {
    insertMentorMessage({
      session_id: "session-001",
      role: "user",
      content: "What does the auth middleware do?",
      mentor_state: "LEARN",
      evidence: null,
      diagram: null,
      created_at: 1_700_000_100,
    });
    insertMentorMessage({
      session_id: "session-001",
      role: "assistant",
      content: "It validates the JWT token.",
      mentor_state: "LEARN",
      evidence: JSON.stringify([{ file: "src/middleware/auth.ts" }]),
      diagram: null,
      created_at: 1_700_000_101,
    });

    const messages = getMessagesForSession("session-001");
    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe("user");
    expect(messages[1]?.role).toBe("assistant");
    expect(messages[1]?.evidence).toContain("auth.ts");
  });
});
