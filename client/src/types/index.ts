// client/src/types/index.ts
// Client-side types for CodeRamp API responses

export interface ApiResponse<T> {
  data: T | null;
  error: string | null;
}

// ── Repository ────────────────────────────────────────────────────────────────

export interface RepoInfo {
  owner: string;
  name: string;
  description: string | null;
  language: string | null;
  stars: number;
  defaultBranch: string;
  url: string;
}

export interface ClassifiedFile {
  path: string;
  role: "entry_point" | "source" | "config" | "test" | "docs" | "other";
  reason: string;
}

export interface ArchitectureResult {
  summary: string;
  layers: string[];
  diagram: string | null;
}

export interface SetupResult {
  prerequisites: string[];
  steps: string[];
  notes: string | null;
}

export interface SecurityFinding {
  finding_type: string;
  severity: "high" | "medium" | "low" | "info";
  file_path: string;
  description: string;
  remediation: string;
  knowledge_check_question: string;
  ai_enriched?: boolean;
}

export interface AnalyzeResponse {
  repoId: string;
  sessionId: string;
  repo: RepoInfo;
  overview: string;
  architecture: ArchitectureResult;
  setup: SetupResult;
  importantFiles: ClassifiedFile[];
  securityFindings: SecurityFinding[];
  isDemo: boolean;
}

// ── Session ───────────────────────────────────────────────────────────────────

export type MentorState = "LEARN" | "CHECK" | "CONTRIBUTE";
export type OverallStatus = "LEARNING" | "NEEDS_PRACTICE" | "CONTRIBUTION_READY";

export interface Session {
  id: string;
  repository_id: string;
  created_at: number;
  updated_at: number;
  mentor_state: MentorState;
  overall_status: OverallStatus;
}

// ── Mentor ────────────────────────────────────────────────────────────────────

export interface Evidence {
  file: string;
  symbol: string | null;
  reason: string;
}

export interface MentorReply {
  role: "assistant";
  content: string;
  evidence: Evidence[];
  diagram: string | null;
  mentor_state: MentorState;
  suggested_transition?: MentorState;
}

export interface CheckReply {
  role: "assistant";
  content: string;
  question_id: number;
  concept_key: string;
  mentor_state: "CHECK";
}

export interface EvaluationReply {
  role: "assistant";
  content: string;
  is_correct: boolean;
  new_score: number;
  concept_key: string;
  gap_id: number | null;
  mentor_state: "CHECK";
}

export interface StoredMessage {
  id: number;
  session_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  mentor_state: string;
  evidence: string | null; // JSON
  diagram: string | null;
  created_at: number;
}

// ── Learning / Knowledge ──────────────────────────────────────────────────────

export interface KnowledgeConcept {
  id: number;
  session_id: string;
  concept_key: string;
  baseline_score: number | null;
  current_score: number | null;
  status: "unknown" | "learning" | "partial" | "understood" | "gap";
  last_assessed_at: number | null;
}

export interface KnowledgeGap {
  id: number;
  session_id: string;
  concept_key: string;
  misconception: string | null;
  teaching_given: string | null;
  resolved: number;
  resolved_at: number | null;
}

// ── Contribution ──────────────────────────────────────────────────────────────

export interface ContributionTask {
  title: string;
  description: string;
  why_suitable: string;
  expected_difficulty: "beginner" | "intermediate";
  relevant_files: string[];
  existing_patterns: string;
  related_tests: string[];
  verification_steps: string;
  security_considerations: string;
  blast_radius_justification: string;
}

export interface ContributionTaskRow {
  id: number;
  session_id: string;
  title: string;
  description: string;
  difficulty: string;
  relevant_files: string | null;
  related_patterns: string | null;
  related_tests: string | null;
  verification_steps: string | null;
  security_considerations: string | null;
  blast_radius_justification: string | null;
  secure_check_result: string | null;
  created_at: number;
}

// ── Readiness ─────────────────────────────────────────────────────────────────

export interface ReadinessReport {
  session_id: string;
  state: OverallStatus;
  overallScore: number;
  conceptScores: Record<string, number | null>;
  gapsResolved: string[];
  gapsRemaining: string[];
  reason: string;
  generatedAt: number;
}

// ── Security pre-contribution ─────────────────────────────────────────────────

export interface PreContributionResult {
  scope_disclaimer: string;
  findings: SecurityFinding[];
  tests_identified: boolean;
  related_tests: string[];
  summary: string;
}
