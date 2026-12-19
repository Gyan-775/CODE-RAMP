// client/src/api/client.ts
// Typed fetch wrappers for all CodeRamp API endpoints.
// Deployed builds use VITE_API_BASE_URL; local development uses the Vite /api proxy.

import type {
  ApiResponse,
  AnalyzeResponse,
  Session,
  MentorReply,
  CheckReply,
  EvaluationReply,
  StoredMessage,
  KnowledgeConcept,
  KnowledgeGap,
  SecurityFinding,
  ContributionTaskRow,
  ReadinessReport,
  PreContributionResult,
  ArchitectureResult,
  ClassifiedFile,
  SetupResult,
} from "../types/index.js";

// ─────────────────────────────────────────────────────────────────────────────
// Base fetch helper
// ─────────────────────────────────────────────────────────────────────────────

export function apiRequestUrl(path: string): string {
  const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");
  if (import.meta.env.PROD && !baseUrl) {
    throw new Error("Backend API URL is not configured. Set VITE_API_BASE_URL in the frontend deployment and rebuild.");
  }
  return `${baseUrl}${path}`;
}

async function apiFetch<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  let res: Response;
  const requestUrl = apiRequestUrl(path);
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 120_000);
  try {
    res = await fetch(requestUrl, {
      headers: { "content-type": "application/json", ...(options?.headers ?? {}) },
      ...options,
      signal: options?.signal ?? controller.signal,
    });
  } catch {
    if (controller.signal.aborted) {
      throw new Error("The request timed out. Check the backend provider configuration and try again.");
    }
    throw new Error("Network error — could not reach the server. Is the server running?");
  } finally {
    window.clearTimeout(timeout);
  }

  let envelope: ApiResponse<T>;
  try {
    envelope = (await res.json()) as ApiResponse<T>;
  } catch {
    throw new Error(`Server error (HTTP ${res.status}). The server returned an unexpected response.`);
  }

  if (envelope.error) throw new Error(envelope.error);
  if (envelope.data === null) throw new Error("No data returned");
  return envelope.data;
}

// ─────────────────────────────────────────────────────────────────────────────
// Repository
// ─────────────────────────────────────────────────────────────────────────────

export async function analyzeRepo(url: string): Promise<AnalyzeResponse> {
  return apiFetch<AnalyzeResponse>("/api/repo/analyze", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
}

export async function analyzeDemo(): Promise<AnalyzeResponse> {
  return apiFetch<AnalyzeResponse>("/api/repo/analyze", {
    method: "POST",
    body: JSON.stringify({ demo: true }),
  });
}

export async function getArchitecture(repoId: string): Promise<{ architecture: ArchitectureResult }> {
  return apiFetch<{ architecture: ArchitectureResult }>(`/api/repo/${repoId}/architecture`);
}

export async function getImportantFiles(repoId: string): Promise<{ importantFiles: ClassifiedFile[] }> {
  return apiFetch<{ importantFiles: ClassifiedFile[] }>(`/api/repo/${repoId}/important-files`);
}

export async function getSetup(repoId: string): Promise<{ setup: SetupResult }> {
  return apiFetch<{ setup: SetupResult }>(`/api/repo/${repoId}/setup`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Session
// ─────────────────────────────────────────────────────────────────────────────

export async function getSession(sessionId: string): Promise<Session> {
  return apiFetch<Session>(`/api/session/${sessionId}`);
}

export async function updateSessionState(
  sessionId: string,
  mentorState: Session["mentor_state"],
): Promise<Session> {
  return apiFetch<Session>(`/api/session/${sessionId}/state`, {
    method: "PATCH",
    body: JSON.stringify({ mentorState }),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Mentor
// ─────────────────────────────────────────────────────────────────────────────

export async function sendMentorMessage(
  sessionId: string,
  message: string,
): Promise<MentorReply> {
  return apiFetch<MentorReply>(`/api/mentor/${sessionId}/message`, {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export async function getMentorHistory(
  sessionId: string,
): Promise<{ messages: StoredMessage[] }> {
  return apiFetch<{ messages: StoredMessage[] }>(`/api/mentor/${sessionId}/history`);
}

export async function clearMentorHistory(sessionId: string): Promise<{ cleared: number }> {
  return apiFetch<{ cleared: number }>(`/api/mentor/${sessionId}/history`, {
    method: "DELETE",
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Learning
// ─────────────────────────────────────────────────────────────────────────────

export async function generateCheckQuestion(
  sessionId: string,
): Promise<CheckReply> {
  return apiFetch<CheckReply>(`/api/learning/${sessionId}/check`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function submitAnswer(
  sessionId: string,
  questionId: number,
  answer: string,
): Promise<EvaluationReply> {
  return apiFetch<EvaluationReply>(`/api/learning/${sessionId}/answer`, {
    method: "POST",
    body: JSON.stringify({ questionId, answer }),
  });
}

export async function getGaps(
  sessionId: string,
): Promise<{ openGaps: KnowledgeGap[]; allGaps: KnowledgeGap[] }> {
  return apiFetch<{ openGaps: KnowledgeGap[]; allGaps: KnowledgeGap[] }>(
    `/api/learning/${sessionId}/gaps`,
  );
}

export async function getProgress(
  sessionId: string,
): Promise<{ concepts: KnowledgeConcept[]; overallScore: number; weakest: KnowledgeConcept[] }> {
  return apiFetch<{
    concepts: KnowledgeConcept[];
    overallScore: number;
    weakest: KnowledgeConcept[];
  }>(`/api/learning/${sessionId}/progress`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Security
// ─────────────────────────────────────────────────────────────────────────────

export async function getSecurityFindings(
  repoId: string,
): Promise<{ findings: SecurityFinding[]; disclaimer: string }> {
  return apiFetch<{ findings: SecurityFinding[]; disclaimer: string }>(
    `/api/security/${repoId}/findings`,
  );
}

export async function runPreContributionCheck(
  sessionId: string,
): Promise<PreContributionResult> {
  return apiFetch<PreContributionResult>(
    `/api/security/${sessionId}/contribution-check`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Contribution
// ─────────────────────────────────────────────────────────────────────────────

export async function generateContributionTask(
  sessionId: string,
): Promise<{ task: ContributionTaskRow; overallScore: number; isDemo: boolean }> {
  return apiFetch<{ task: ContributionTaskRow; overallScore: number; isDemo: boolean }>(
    `/api/contribution/${sessionId}/generate`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export async function getContributionTask(
  sessionId: string,
): Promise<{ task: ContributionTaskRow }> {
  return apiFetch<{ task: ContributionTaskRow }>(`/api/contribution/${sessionId}/task`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Readiness
// ─────────────────────────────────────────────────────────────────────────────

export async function getReadinessReport(
  sessionId: string,
): Promise<ReadinessReport> {
  return apiFetch<ReadinessReport>(`/api/readiness/${sessionId}/report`);
}
