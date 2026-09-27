-- CodeRamp SQLite Schema
-- All tables use CREATE TABLE IF NOT EXISTS so this is safe to re-run on every startup.

-- ─────────────────────────────────────────────────────────────────────────────
-- repositories
-- Stores metadata about each analyzed repository.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS repositories (
  id             TEXT    PRIMARY KEY,
  github_url     TEXT    NOT NULL UNIQUE,
  owner          TEXT    NOT NULL,
  name           TEXT    NOT NULL,
  default_branch TEXT,
  description    TEXT,
  language       TEXT,
  stars          INTEGER DEFAULT 0,
  digest         TEXT,
  analyzed_at    INTEGER,
  is_demo        INTEGER NOT NULL DEFAULT 0
);

-- ─────────────────────────────────────────────────────────────────────────────
-- onboarding_sessions
-- One session per developer per repository.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS onboarding_sessions (
  id             TEXT    PRIMARY KEY,
  repository_id  TEXT    NOT NULL REFERENCES repositories(id),
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  mentor_state   TEXT    NOT NULL DEFAULT 'LEARN',
  overall_status TEXT    NOT NULL DEFAULT 'LEARNING'
);

-- ─────────────────────────────────────────────────────────────────────────────
-- knowledge_concepts
-- One row per (session, concept_key). Tracks per-concept understanding scores.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS knowledge_concepts (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id       TEXT    NOT NULL REFERENCES onboarding_sessions(id),
  concept_key      TEXT    NOT NULL,
  baseline_score   INTEGER,
  current_score    INTEGER,
  status           TEXT    NOT NULL DEFAULT 'unknown',
  last_assessed_at INTEGER,
  UNIQUE (session_id, concept_key)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- assessment_questions
-- AI-generated, repository-specific questions for each concept.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS assessment_questions (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id          TEXT    NOT NULL REFERENCES onboarding_sessions(id),
  concept_key         TEXT    NOT NULL,
  question_text       TEXT    NOT NULL,
  correct_answer_hint TEXT,
  created_at          INTEGER NOT NULL
);

-- ─────────────────────────────────────────────────────────────────────────────
-- assessment_attempts
-- Each time the developer answers a question.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS assessment_attempts (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  question_id      INTEGER NOT NULL REFERENCES assessment_questions(id),
  session_id       TEXT    NOT NULL REFERENCES onboarding_sessions(id),
  developer_answer TEXT    NOT NULL,
  is_correct       INTEGER NOT NULL DEFAULT 0,
  ai_feedback      TEXT,
  attempted_at     INTEGER NOT NULL
);

-- ─────────────────────────────────────────────────────────────────────────────
-- knowledge_gaps
-- Recorded when an incorrect answer reveals a misconception.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS knowledge_gaps (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id     TEXT    NOT NULL REFERENCES onboarding_sessions(id),
  concept_key    TEXT    NOT NULL,
  misconception  TEXT,
  teaching_given TEXT,
  resolved       INTEGER NOT NULL DEFAULT 0,
  resolved_at    INTEGER
);

-- ─────────────────────────────────────────────────────────────────────────────
-- mentor_messages
-- Full conversation history for a session.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mentor_messages (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id   TEXT    NOT NULL REFERENCES onboarding_sessions(id),
  role         TEXT    NOT NULL,
  content      TEXT    NOT NULL,
  mentor_state TEXT    NOT NULL,
  evidence     TEXT,
  diagram      TEXT,
  created_at   INTEGER NOT NULL
);

-- ─────────────────────────────────────────────────────────────────────────────
-- security_findings
-- Results of the Security Preflight scan.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS security_findings (
  id                       INTEGER PRIMARY KEY AUTOINCREMENT,
  repository_id            TEXT    NOT NULL REFERENCES repositories(id),
  session_id               TEXT    NOT NULL REFERENCES onboarding_sessions(id),
  finding_type             TEXT    NOT NULL,
  severity                 TEXT    NOT NULL,
  file_path                TEXT,
  description              TEXT    NOT NULL,
  remediation              TEXT,
  knowledge_check_question TEXT,
  developer_understood     INTEGER
);

-- ─────────────────────────────────────────────────────────────────────────────
-- contribution_tasks
-- The generated first-contribution task for a session.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS contribution_tasks (
  id                       INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id               TEXT    NOT NULL REFERENCES onboarding_sessions(id),
  title                    TEXT    NOT NULL,
  description              TEXT    NOT NULL,
  difficulty               TEXT    NOT NULL DEFAULT 'beginner',
  relevant_files           TEXT,
  related_patterns         TEXT,
  related_tests            TEXT,
  verification_steps       TEXT,
  security_considerations  TEXT,
  blast_radius_justification TEXT,
  secure_check_result      TEXT,
  created_at               INTEGER NOT NULL
);

-- ─────────────────────────────────────────────────────────────────────────────
-- readiness_reports
-- Final readiness snapshot for a session (one per session).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS readiness_reports (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id         TEXT    NOT NULL UNIQUE REFERENCES onboarding_sessions(id),
  knowledge_summary  TEXT,
  gaps_resolved      TEXT,
  gaps_remaining     TEXT,
  security_summary   TEXT,
  final_state        TEXT    NOT NULL DEFAULT 'LEARNING',
  generated_at       INTEGER NOT NULL
);
