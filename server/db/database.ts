/**
 * server/db/database.ts
 *
 * Database access layer using Node's built-in `node:sqlite` module.
 * Available since Node 22.5 (stable in 22.5+); no external package needed.
 *
 * NOTE: better-sqlite3 was the original plan choice but requires a native
 * build (node-gyp + Python/MSVC). Node 24 on Windows without build tools
 * makes that impractical. `node:sqlite` provides identical synchronous
 * semantics with zero installation cost.
 */

import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

// ─────────────────────────────────────────────────────────────────────────────
// Types mirroring the schema rows (subset of columns used by helpers)
// ─────────────────────────────────────────────────────────────────────────────

export interface Repository {
  id: string;
  github_url: string;
  owner: string;
  name: string;
  default_branch: string | null;
  description: string | null;
  language: string | null;
  stars: number;
  digest: string | null;
  analyzed_at: number | null;
  is_demo: number;
}

export interface OnboardingSession {
  id: string;
  repository_id: string;
  created_at: number;
  updated_at: number;
  mentor_state: "LEARN" | "CHECK" | "CONTRIBUTE";
  overall_status: "LEARNING" | "NEEDS_PRACTICE" | "CONTRIBUTION_READY";
}

export interface KnowledgeConcept {
  id: number;
  session_id: string;
  concept_key: string;
  baseline_score: number | null;
  current_score: number | null;
  status: "unknown" | "learning" | "partial" | "understood" | "gap";
  last_assessed_at: number | null;
}

export interface MentorMessage {
  id: number;
  session_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  mentor_state: string;
  evidence: string | null;
  diagram: string | null;
  created_at: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Singleton database instance
// ─────────────────────────────────────────────────────────────────────────────

let _db: DatabaseSync | null = null;

/**
 * Open (or return the already-open) database.
 * Creates the schema on first open.
 */
export function getDb(dbPath?: string): DatabaseSync {
  if (_db) return _db;

  const resolvedPath = dbPath ?? process.env["DB_PATH"] ?? ":memory:";
  _db = new DatabaseSync(resolvedPath);

  // Enable WAL mode for better concurrent read performance
  _db.exec("PRAGMA journal_mode = WAL;");
  _db.exec("PRAGMA foreign_keys = ON;");

  // Run schema migrations (idempotent — CREATE TABLE IF NOT EXISTS)
  const schemaPath = join(__dirname, "schema.sql");
  const schema = readFileSync(schemaPath, "utf8");
  _db.exec(schema);

  return _db;
}

/**
 * Close the database. Useful in tests to reset state between runs.
 */
export function closeDb(): void {
  if (_db) {
    _db.close();
    _db = null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Repository helpers
// ─────────────────────────────────────────────────────────────────────────────

export function upsertRepository(repo: Repository): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO repositories
      (id, github_url, owner, name, default_branch, description, language,
       stars, digest, analyzed_at, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      default_branch = excluded.default_branch,
      description    = excluded.description,
      language       = excluded.language,
      stars          = excluded.stars,
      digest         = excluded.digest,
      analyzed_at    = excluded.analyzed_at
  `).run(
    repo.id,
    repo.github_url,
    repo.owner,
    repo.name,
    repo.default_branch,
    repo.description,
    repo.language,
    repo.stars,
    repo.digest,
    repo.analyzed_at,
    repo.is_demo,
  );
}

export function getRepository(id: string): Repository | undefined {
  const db = getDb();
  return db
    .prepare("SELECT * FROM repositories WHERE id = ?")
    .get(id) as Repository | undefined;
}

export function getRepositoryByGithubUrl(githubUrl: string): Repository | undefined {
  const db = getDb();
  return db
    .prepare("SELECT * FROM repositories WHERE github_url = ?")
    .get(githubUrl) as Repository | undefined;
}

export function getRepositoryByUrl(url: string): Repository | undefined {
  const db = getDb();
  return db
    .prepare("SELECT * FROM repositories WHERE github_url = ?")
    .get(url) as Repository | undefined;
}

// ─────────────────────────────────────────────────────────────────────────────
// Session helpers
// ─────────────────────────────────────────────────────────────────────────────

export function createSession(session: OnboardingSession): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO onboarding_sessions
      (id, repository_id, created_at, updated_at, mentor_state, overall_status)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    session.id,
    session.repository_id,
    session.created_at,
    session.updated_at,
    session.mentor_state,
    session.overall_status,
  );
}

export function getSession(id: string): OnboardingSession | undefined {
  const db = getDb();
  return db
    .prepare("SELECT * FROM onboarding_sessions WHERE id = ?")
    .get(id) as OnboardingSession | undefined;
}

export function updateSessionState(
  id: string,
  mentorState: OnboardingSession["mentor_state"],
  overallStatus: OnboardingSession["overall_status"],
): void {
  const db = getDb();
  db.prepare(`
    UPDATE onboarding_sessions
    SET mentor_state = ?, overall_status = ?, updated_at = ?
    WHERE id = ?
  `).run(mentorState, overallStatus, Date.now(), id);
}

// ─────────────────────────────────────────────────────────────────────────────
// Knowledge concept helpers
// ─────────────────────────────────────────────────────────────────────────────

export function upsertKnowledgeConcept(
  concept: Omit<KnowledgeConcept, "id">,
): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO knowledge_concepts
      (session_id, concept_key, baseline_score, current_score, status, last_assessed_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(session_id, concept_key) DO UPDATE SET
      baseline_score   = CASE WHEN baseline_score IS NULL THEN excluded.baseline_score ELSE baseline_score END,
      current_score    = excluded.current_score,
      status           = excluded.status,
      last_assessed_at = excluded.last_assessed_at
  `).run(
    concept.session_id,
    concept.concept_key,
    concept.baseline_score,
    concept.current_score,
    concept.status,
    concept.last_assessed_at,
  );
}

export function getConceptsForSession(sessionId: string): KnowledgeConcept[] {
  const db = getDb();
  return db
    .prepare("SELECT * FROM knowledge_concepts WHERE session_id = ? ORDER BY id")
    .all(sessionId) as unknown as KnowledgeConcept[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Mentor message helpers
// ─────────────────────────────────────────────────────────────────────────────

export function insertMentorMessage(
  msg: Omit<MentorMessage, "id">,
): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO mentor_messages
      (session_id, role, content, mentor_state, evidence, diagram, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    msg.session_id,
    msg.role,
    msg.content,
    msg.mentor_state,
    msg.evidence,
    msg.diagram,
    msg.created_at,
  );
}

export function getMessagesForSession(sessionId: string): MentorMessage[] {
  const db = getDb();
  return db
    .prepare(
      "SELECT * FROM mentor_messages WHERE session_id = ? ORDER BY created_at",
    )
    .all(sessionId) as unknown as MentorMessage[];
}

export function clearMessagesForSession(sessionId: string): number {
  const db = getDb();
  const result = db
    .prepare("DELETE FROM mentor_messages WHERE session_id = ?")
    .run(sessionId);
  return Number(result.changes);
}

// ─────────────────────────────────────────────────────────────────────────────
// Assessment question helpers
// ─────────────────────────────────────────────────────────────────────────────

export interface AssessmentQuestion {
  id: number;
  session_id: string;
  concept_key: string;
  question_text: string;
  correct_answer_hint: string | null;
  created_at: number;
}

export function insertAssessmentQuestion(
  q: Omit<AssessmentQuestion, "id">,
): number {
  const db = getDb();
  const result = db.prepare(`
    INSERT INTO assessment_questions
      (session_id, concept_key, question_text, correct_answer_hint, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(q.session_id, q.concept_key, q.question_text, q.correct_answer_hint, q.created_at);
  return Number(result.lastInsertRowid);
}

export function getAssessmentQuestion(id: number): AssessmentQuestion | undefined {
  const db = getDb();
  return db
    .prepare("SELECT * FROM assessment_questions WHERE id = ?")
    .get(id) as AssessmentQuestion | undefined;
}

export function getAssessmentQuestionForSession(
  id: number,
  sessionId: string,
): AssessmentQuestion | undefined {
  const db = getDb();
  return db
    .prepare("SELECT * FROM assessment_questions WHERE id = ? AND session_id = ?")
    .get(id, sessionId) as AssessmentQuestion | undefined;
}

// ─────────────────────────────────────────────────────────────────────────────
// Assessment attempt helpers
// ─────────────────────────────────────────────────────────────────────────────

export interface AssessmentAttempt {
  id: number;
  question_id: number;
  session_id: string;
  developer_answer: string;
  is_correct: number; // 0 | 1
  ai_feedback: string | null;
  attempted_at: number;
}

export function insertAssessmentAttempt(
  a: Omit<AssessmentAttempt, "id">,
): number {
  const db = getDb();
  const result = db.prepare(`
    INSERT INTO assessment_attempts
      (question_id, session_id, developer_answer, is_correct, ai_feedback, attempted_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(a.question_id, a.session_id, a.developer_answer, a.is_correct, a.ai_feedback, a.attempted_at);
  return Number(result.lastInsertRowid);
}

// ─────────────────────────────────────────────────────────────────────────────
// Knowledge gap helpers
// ─────────────────────────────────────────────────────────────────────────────

export interface KnowledgeGap {
  id: number;
  session_id: string;
  concept_key: string;
  misconception: string | null;
  teaching_given: string | null;
  resolved: number; // 0 | 1
  resolved_at: number | null;
}

export function insertKnowledgeGap(
  gap: Omit<KnowledgeGap, "id">,
): number {
  const db = getDb();
  const result = db.prepare(`
    INSERT INTO knowledge_gaps
      (session_id, concept_key, misconception, teaching_given, resolved, resolved_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(gap.session_id, gap.concept_key, gap.misconception, gap.teaching_given, gap.resolved, gap.resolved_at);
  return Number(result.lastInsertRowid);
}

export function resolveKnowledgeGap(id: number): void {
  const db = getDb();
  db.prepare(`
    UPDATE knowledge_gaps SET resolved = 1, resolved_at = ? WHERE id = ?
  `).run(Date.now(), id);
}

export function getOpenGapsForSession(sessionId: string): KnowledgeGap[] {
  const db = getDb();
  return db
    .prepare("SELECT * FROM knowledge_gaps WHERE session_id = ? AND resolved = 0 ORDER BY id")
    .all(sessionId) as unknown as KnowledgeGap[];
}

export function getAllGapsForSession(sessionId: string): KnowledgeGap[] {
  const db = getDb();
  return db
    .prepare("SELECT * FROM knowledge_gaps WHERE session_id = ? ORDER BY id")
    .all(sessionId) as unknown as KnowledgeGap[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Contribution task helpers
// ─────────────────────────────────────────────────────────────────────────────

export interface ContributionTaskRow {
  id: number;
  session_id: string;
  title: string;
  description: string;
  difficulty: string;
  relevant_files: string | null;       // JSON array
  related_patterns: string | null;
  related_tests: string | null;        // JSON array
  verification_steps: string | null;
  security_considerations: string | null;
  blast_radius_justification: string | null;
  secure_check_result: string | null;
  created_at: number;
}

export function insertContributionTask(
  task: Omit<ContributionTaskRow, "id">,
): number {
  const db = getDb();
  const result = db.prepare(`
    INSERT INTO contribution_tasks
      (session_id, title, description, difficulty, relevant_files, related_patterns,
       related_tests, verification_steps, security_considerations,
       blast_radius_justification, secure_check_result, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    task.session_id, task.title, task.description, task.difficulty,
    task.relevant_files, task.related_patterns, task.related_tests,
    task.verification_steps, task.security_considerations,
    task.blast_radius_justification, task.secure_check_result, task.created_at,
  );
  return Number(result.lastInsertRowid);
}

export function getContributionTaskForSession(sessionId: string): ContributionTaskRow | undefined {
  const db = getDb();
  return db
    .prepare("SELECT * FROM contribution_tasks WHERE session_id = ? ORDER BY id DESC LIMIT 1")
    .get(sessionId) as ContributionTaskRow | undefined;
}

// ─────────────────────────────────────────────────────────────────────────────
// Readiness report helpers
// ─────────────────────────────────────────────────────────────────────────────

export interface ReadinessReportRow {
  id: number;
  session_id: string;
  knowledge_summary: string | null;    // JSON
  gaps_resolved: string | null;        // JSON array
  gaps_remaining: string | null;       // JSON array
  security_summary: string | null;     // JSON
  final_state: string;
  generated_at: number;
}

export function upsertReadinessReport(
  report: Omit<ReadinessReportRow, "id">,
): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO readiness_reports
      (session_id, knowledge_summary, gaps_resolved, gaps_remaining,
       security_summary, final_state, generated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(session_id) DO UPDATE SET
      knowledge_summary = excluded.knowledge_summary,
      gaps_resolved     = excluded.gaps_resolved,
      gaps_remaining    = excluded.gaps_remaining,
      security_summary  = excluded.security_summary,
      final_state       = excluded.final_state,
      generated_at      = excluded.generated_at
  `).run(
    report.session_id, report.knowledge_summary, report.gaps_resolved,
    report.gaps_remaining, report.security_summary, report.final_state,
    report.generated_at,
  );
}

export function getReadinessReport(sessionId: string): ReadinessReportRow | undefined {
  const db = getDb();
  return db
    .prepare("SELECT * FROM readiness_reports WHERE session_id = ?")
    .get(sessionId) as ReadinessReportRow | undefined;
}
