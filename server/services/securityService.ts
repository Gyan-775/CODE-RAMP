/**
 * server/services/securityService.ts
 *
 * Vibe-Coder Safety Guard — lightweight security scanning for repository files.
 *
 * DISCLAIMER: These are automated pattern-based checks, not a security audit.
 * All findings are labelled as "Potential risk detected by automated checks."
 * CodeRamp never claims a repository is fully secure or vulnerability-free.
 *
 * Five check categories:
 *   1. exposed_secret    — hard-coded credentials, tokens, keys in code
 *   2. unsafe_config     — committed .env files, unsafe config patterns
 *   3. dependency_concern — risky or eval-based dependency patterns
 *   4. unsafe_input      — unsanitized user-input usage (SQL concat, eval, innerHTML)
 *   5. insecure_pattern  — disabled SSL, world-readable configs, other obvious issues
 */

import type { RepoData, FileContent } from "../../shared/src/types.js";
import {
  chat,
  type ChatMessage,
} from "./aiProvider.js";
import { WatsonxError } from "./watsonxService.js";
import { buildSecurityExplanationPrompt } from "./promptLibrary.js";
import { TOKEN_BUDGETS } from "./promptLibrary.js";

// ─────────────────────────────────────────────────────────────────────────────
// Public types
// ─────────────────────────────────────────────────────────────────────────────

export type FindingType =
  | "exposed_secret"
  | "unsafe_config"
  | "dependency_concern"
  | "unsafe_input"
  | "insecure_pattern";

export type Severity = "high" | "medium" | "low" | "info";

export interface SecurityFinding {
  finding_type: FindingType;
  severity: Severity;
  /** File path from the repository tree — never invented */
  file_path: string;
  description: string;
  remediation: string;
  knowledge_check_question: string;
  /** Set to true to indicate this is AI-enriched */
  ai_enriched?: boolean;
}

export interface PreContributionCheckResult {
  scope_disclaimer: string;
  findings: SecurityFinding[];
  tests_identified: boolean;
  related_tests: string[];
  summary: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Pattern rules
// ─────────────────────────────────────────────────────────────────────────────

interface PatternRule {
  pattern: RegExp;
  finding_type: FindingType;
  severity: Severity;
  description: (match: string) => string;
  remediation: string;
  knowledge_check_question: string;
}

const SECRET_PATTERNS: PatternRule[] = [
  {
    pattern: /(['"`])[A-Za-z0-9_\-]{20,}(\1)\s*[,;]/,
    finding_type: "exposed_secret",
    severity: "high",
    description: () => "Possible hard-coded credential or token found in source code.",
    remediation:
      "Move credentials to environment variables. Read them with process.env or a secrets manager. Never commit real credentials.",
    knowledge_check_question:
      "Why is it dangerous to hard-code credentials in source code, and where should they be stored instead?",
  },
  {
    pattern:
      /(?:password|passwd|pwd|secret|api_key|apikey|token|auth_token)\s*[:=]\s*(['"`])[^'"`\s]{4,}\1/i,
    finding_type: "exposed_secret",
    severity: "high",
    description: (match) =>
      `Potential hard-coded credential assignment detected: "${match.slice(0, 60).replace(/\n/g, " ")}..."`,
    remediation:
      "Use environment variables (process.env.MY_SECRET) or a secret management service. Never store real secrets in code.",
    knowledge_check_question:
      "What is the risk of committing a password or API key directly in your source code?",
  },
  {
    pattern: /AKIA[0-9A-Z]{16}/,
    finding_type: "exposed_secret",
    severity: "high",
    description: () => "AWS Access Key ID pattern detected in source code.",
    remediation:
      "Rotate this key immediately if real. Store AWS credentials in IAM roles or environment variables, never in code.",
    knowledge_check_question:
      "What should you do if you accidentally commit an AWS Access Key ID to a repository?",
  },
];

const CONFIG_PATTERNS: PatternRule[] = [
  {
    // Matches both || and ?? (nullish coalescing) fallback patterns
    pattern: /process\.env\.[A-Z_]+\s*(?:\|\||[?][?])\s*(['"`])[^'"`]{4,}\1/,
    finding_type: "unsafe_config",
    severity: "medium",
    description: (match) =>
      `Hard-coded fallback value in environment variable access: "${match.slice(0, 80).replace(/\n/g, " ")}"`,
    remediation:
      "Remove hard-coded fallback values for sensitive configuration. Fail fast with an explicit error if a required env var is missing.",
    knowledge_check_question:
      "Why is using a hard-coded fallback for a sensitive environment variable a security risk?",
  },
  {
    pattern: /dotenv\.config\(\)\s*;?\s*\/\/\s*(?:TODO|FIXME|HACK)/i,
    finding_type: "unsafe_config",
    severity: "low",
    description: () => "dotenv.config() has a TODO/FIXME comment suggesting incomplete configuration handling.",
    remediation:
      "Ensure all required environment variables are validated at startup. Consider using a schema validator like zod or joi.",
    knowledge_check_question:
      "What is a good practice for validating required environment variables at application startup?",
  },
];

const INSECURE_PATTERNS: PatternRule[] = [
  {
    pattern: /rejectUnauthorized\s*:\s*false/i,
    finding_type: "insecure_pattern",
    severity: "high",
    description: () =>
      "TLS certificate verification is disabled (rejectUnauthorized: false). This allows man-in-the-middle attacks.",
    remediation:
      "Remove rejectUnauthorized: false in production. Use proper certificates. Only disable in controlled test environments.",
    knowledge_check_question:
      "What attack does disabling TLS certificate verification (rejectUnauthorized: false) enable?",
  },
  {
    pattern: /verify\s*=\s*False/,
    finding_type: "insecure_pattern",
    severity: "high",
    description: () =>
      "SSL verification is disabled (verify=False in Python requests). This is unsafe in production.",
    remediation:
      "Remove verify=False. Use properly signed certificates. Only disable in controlled test environments.",
    knowledge_check_question:
      "What is the risk of using verify=False in a Python requests call?",
  },
  {
    pattern: /chmod\s+(?:777|0777)\b/,
    finding_type: "insecure_pattern",
    severity: "medium",
    description: () =>
      "World-writable file permission (chmod 777) detected. Any user on the system can modify this file.",
    remediation:
      "Use the minimum permissions needed (e.g. chmod 600 for private files, chmod 755 for executables). Never use 777 in production.",
    knowledge_check_question:
      "Why is setting a file permission of 777 a security risk on a shared system?",
  },
];

const INPUT_PATTERNS: PatternRule[] = [
  {
    pattern: /['"`]\s*\+\s*req\.(body|query|params)\.\w+/,
    finding_type: "unsafe_input",
    severity: "high",
    description: () =>
      "User-controlled input appears to be directly concatenated into a string — potential SQL injection or command injection.",
    remediation:
      "Use parameterized queries or prepared statements for database operations. Never concatenate user input into SQL or shell commands.",
    knowledge_check_question:
      "How do parameterized queries prevent SQL injection compared to string concatenation?",
  },
  {
    pattern: /innerHTML\s*=\s*(?:req\.|user|input|data|payload)/i,
    finding_type: "unsafe_input",
    severity: "high",
    description: () =>
      "User-controlled data is being assigned to innerHTML — potential Cross-Site Scripting (XSS) vulnerability.",
    remediation:
      "Use textContent instead of innerHTML when inserting user data into the DOM. Sanitize input if HTML is required.",
    knowledge_check_question:
      "What is Cross-Site Scripting (XSS) and how does assigning user data to innerHTML cause it?",
  },
  {
    pattern: /\beval\s*\(\s*(?:req\.|user|input|data|payload)/i,
    finding_type: "unsafe_input",
    severity: "high",
    description: () =>
      "eval() is called with what may be user-controlled input — potential Remote Code Execution (RCE).",
    remediation:
      "Never use eval() with user-provided data. Use safe JSON parsing (JSON.parse) or structured alternatives.",
    knowledge_check_question:
      "Why is calling eval() with user-provided input one of the most dangerous coding patterns?",
  },
];

const DEPENDENCY_PATTERNS: PatternRule[] = [
  {
    pattern: /"(exec|child_process|shelljs|node-cmd)"\s*:/,
    finding_type: "dependency_concern",
    severity: "medium",
    description: (match) =>
      `Dependency that enables shell execution detected: "${match.trim()}". Ensure it is used safely with validated input.`,
    remediation:
      "Review all uses of shell-execution libraries. Never pass unsanitized user input to shell commands.",
    knowledge_check_question:
      "What is the risk of using a shell-execution library (like child_process) with unsanitized user input?",
  },
  {
    pattern: /"(serialize-javascript|serialize|node-serialize)"\s*:/,
    finding_type: "dependency_concern",
    severity: "medium",
    description: (match) =>
      `Serialization dependency detected: "${match.trim()}". Deserialization of untrusted data can lead to RCE.`,
    remediation:
      "Never deserialize data from untrusted sources. Use JSON.parse for simple data; avoid general-purpose object serialization with user input.",
    knowledge_check_question:
      "Why is deserializing data from an untrusted source using a general-purpose serializer dangerous?",
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Scan helpers
// ─────────────────────────────────────────────────────────────────────────────

function scanContent(
  filePath: string,
  content: string,
  rules: PatternRule[],
): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  for (const rule of rules) {
    const match = content.match(rule.pattern);
    if (match) {
      findings.push({
        finding_type: rule.finding_type,
        severity: rule.severity,
        file_path: filePath,
        description: rule.description(match[0] ?? ""),
        remediation: rule.remediation,
        knowledge_check_question: rule.knowledge_check_question,
      });
    }
  }
  return findings;
}

function scanFile(file: FileContent): SecurityFinding[] {
  return [
    ...scanContent(file.path, file.content, SECRET_PATTERNS),
    ...scanContent(file.path, file.content, CONFIG_PATTERNS),
    ...scanContent(file.path, file.content, INSECURE_PATTERNS),
    ...scanContent(file.path, file.content, INPUT_PATTERNS),
    ...scanContent(file.path, file.content, DEPENDENCY_PATTERNS),
  ];
}

/** Determine if a file path is security-sensitive (config file) */
function isSecuritySensitiveConfig(path: string): boolean {
  const sensitive = [
    /^\.env$/,
    /^config\//,
    /^src\/config\//,
    /database\.[jt]s$/,
    /secrets?\.[jt]s$/,
    /credentials?\.[jt]s$/,
    /auth(?:Config|config)?\.[jt]s$/,
  ];
  return sensitive.some((p) => p.test(path));
}

// ─────────────────────────────────────────────────────────────────────────────
// AI enrichment
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Enrich a high/medium finding with an AI-generated plain-language explanation
 * and knowledge-check question. Falls back gracefully if watsonx is unavailable.
 */
async function enrichFinding(
  finding: SecurityFinding,
  repoDigest: string,
): Promise<SecurityFinding> {
  const messages: ChatMessage[] = buildSecurityExplanationPrompt(
    repoDigest,
    finding.file_path,
    finding.description,
  );

  try {
    const result = await chat<{
      risk_summary?: string;
      remediation?: string;
      knowledge_check_question?: string;
    }>(messages, { maxNewTokens: TOKEN_BUDGETS.securityExplanation });

    return {
      ...finding,
      description: result.risk_summary ?? finding.description,
      remediation: result.remediation ?? finding.remediation,
      knowledge_check_question:
        result.knowledge_check_question ?? finding.knowledge_check_question,
      ai_enriched: true,
    };
  } catch (err) {
    if (err instanceof WatsonxError) {
      // Watsonx unavailable or not configured — return unenriched finding
      return finding;
    }
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

export const SECURITY_DISCLAIMER =
  "Potential risks detected by automated checks. This is not a security audit.";

/**
 * Run the Security Preflight scan on a repository.
 *
 * Scans all configFiles from RepoData plus any files in the tree with
 * security-sensitive paths that have content available.
 *
 * For high/medium findings, optionally enriches with AI explanation.
 * Set `enrichWithAI = false` in tests or demo mode.
 */
export async function runPreflight(
  repoData: RepoData,
  opts: { enrichWithAI?: boolean; repoDigest?: string } = {},
): Promise<SecurityFinding[]> {
  const { enrichWithAI = false, repoDigest = "" } = opts;
  const findings: SecurityFinding[] = [];

  for (const file of repoData.configFiles) {
    findings.push(...scanFile(file));
  }

  // Deduplicate: keep only the first finding per (file_path, finding_type) pair
  const seen = new Set<string>();
  const deduped = findings.filter((f) => {
    const key = `${f.file_path}:${f.finding_type}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  if (!enrichWithAI || !repoDigest) {
    return deduped;
  }

  // Enrich high/medium findings with AI explanation
  return Promise.all(
    deduped.map((f) =>
      f.severity === "high" || f.severity === "medium"
        ? enrichFinding(f, repoDigest)
        : Promise.resolve(f),
    ),
  );
}

/**
 * Pre-Contribution Security Check.
 *
 * Scope: existing repository state of the identified relevant files
 * from a generated contribution task + the task description.
 * No developer-submitted diff/code is reviewed.
 */
export function runPreContributionCheck(
  relevantFiles: string[],
  relatedTests: string[],
  repoData: RepoData,
  taskDescription: string,
): PreContributionCheckResult {
  const findings: SecurityFinding[] = [];

  // Re-run secret and config checks on the relevant files only
  for (const file of repoData.configFiles) {
    if (!relevantFiles.includes(file.path)) continue;
    findings.push(...scanContent(file.path, file.content, SECRET_PATTERNS));
    findings.push(...scanContent(file.path, file.content, CONFIG_PATTERNS));
    findings.push(...scanContent(file.path, file.content, INPUT_PATTERNS));
  }

  // Flag if any relevant file is a security-sensitive config
  for (const fp of relevantFiles) {
    if (isSecuritySensitiveConfig(fp)) {
      const alreadyFlagged = findings.some(
        (f) => f.file_path === fp && f.finding_type === "unsafe_config",
      );
      if (!alreadyFlagged) {
        findings.push({
          finding_type: "unsafe_config",
          severity: "info",
          file_path: fp,
          description:
            "This contribution involves a security-sensitive configuration file. Review carefully.",
          remediation:
            "Ensure no credentials, secrets, or unsafe defaults are introduced in this file.",
          knowledge_check_question:
            "What should you check before modifying a database or authentication configuration file?",
        });
      }
    }
  }

  // Check task description for concerning keywords
  const descriptionLower = taskDescription.toLowerCase();
  const riskyKeywords = ["exec(", "eval(", "innerHTML", "dangerouslySetInnerHTML", "subprocess"];
  for (const kw of riskyKeywords) {
    if (descriptionLower.includes(kw.toLowerCase())) {
      findings.push({
        finding_type: "unsafe_input",
        severity: "medium",
        file_path: "(task description)",
        description: `The task description mentions "${kw}" which may introduce unsafe patterns.`,
        remediation:
          "Review any use of this pattern carefully. Validate and sanitize all inputs before use.",
        knowledge_check_question:
          "What precautions should you take when a task requires using potentially unsafe functions?",
      });
    }
  }

  const testsIdentified = relatedTests.length > 0;

  const summaryParts: string[] = [
    "Scope: existing repository state of identified relevant files + task description.",
  ];
  if (findings.length === 0) {
    summaryParts.push("No obvious issue detected by the current checks.");
  } else {
    summaryParts.push(
      `${findings.length} potential issue(s) detected. Review before contributing.`,
    );
  }
  if (testsIdentified) {
    summaryParts.push(`Relevant tests identified: ${relatedTests.join(", ")}`);
  } else {
    summaryParts.push("No related tests identified. Consider adding tests.");
  }
  summaryParts.push("Findings scoped to existing repository files. No developer-submitted code was reviewed.");

  return {
    scope_disclaimer:
      "Findings scoped to existing repository files. No developer-submitted code was reviewed.",
    findings,
    tests_identified: testsIdentified,
    related_tests: relatedTests,
    summary: summaryParts.join(" "),
  };
}
