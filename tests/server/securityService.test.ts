import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  runPreflight,
  runPreContributionCheck,
  SECURITY_DISCLAIMER,
  type SecurityFinding,
} from "../../server/services/securityService.js";
import { loadDemoRepo, clearDemoCache } from "../../server/services/demoService.js";
import type { RepoData, FileContent } from "../../shared/src/types.js";

// ─────────────────────────────────────────────────────────────────────────────
// Mock watsonxService so no real AI calls happen in tests
// ─────────────────────────────────────────────────────────────────────────────

vi.mock("../../server/services/aiProvider.js", () => ({
  chat: vi.fn().mockResolvedValue({
    risk_summary: "AI-enriched risk summary",
    remediation: "AI-enriched remediation",
    knowledge_check_question: "AI-enriched question?",
  }),
}));

vi.mock("../../server/services/watsonxService.js", () => ({
  chat: vi.fn().mockResolvedValue({
    risk_summary: "AI-enriched risk summary",
    remediation: "AI-enriched remediation",
    knowledge_check_question: "AI-enriched question?",
  }),
  WatsonxError: class WatsonxError extends Error {
    constructor(msg: string) { super(msg); this.name = "WatsonxError"; }
  },
}));

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function makeRepoWithFiles(files: FileContent[]): RepoData {
  return {
    github_url: "https://github.com/test/repo",
    owner: "test",
    name: "repo",
    default_branch: "main",
    description: null,
    language: "TypeScript",
    stars: 0,
    forks: 0,
    topics: [],
    tree: files.map((f) => ({ path: f.path, type: "blob" as const })),
    readme: null,
    configFiles: files,
    isDemo: false,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// SECURITY_DISCLAIMER
// ─────────────────────────────────────────────────────────────────────────────

describe("SECURITY_DISCLAIMER", () => {
  it("does not claim the application is secure", () => {
    expect(SECURITY_DISCLAIMER).not.toMatch(/100%\s*secure/i);
    expect(SECURITY_DISCLAIMER).not.toMatch(/fully secure/i);
    expect(SECURITY_DISCLAIMER).not.toMatch(/vulnerability.free/i);
  });

  it("mentions automated checks", () => {
    expect(SECURITY_DISCLAIMER).toMatch(/automated checks/i);
  });

  it("states it is not a security audit", () => {
    expect(SECURITY_DISCLAIMER).toMatch(/not a security audit/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Finding type: exposed_secret
// ─────────────────────────────────────────────────────────────────────────────

describe("runPreflight — exposed_secret", () => {
  it("detects a hard-coded password assignment", async () => {
    const repo = makeRepoWithFiles([
      {
        path: "src/config/db.ts",
        content: `const DB_PASSWORD = process.env.DB_PASSWORD ?? 'dev-only-do-not-use';`,
      },
    ]);
    const findings = await runPreflight(repo);
    // This matches the unsafe_config pattern (env fallback) AND may match secret patterns
    expect(findings.length).toBeGreaterThan(0);
    const secretOrConfig = findings.find(
      (f) => f.finding_type === "exposed_secret" || f.finding_type === "unsafe_config",
    );
    expect(secretOrConfig).toBeDefined();
  });

  it("detects an AWS Access Key ID pattern", async () => {
    const repo = makeRepoWithFiles([
      {
        path: "src/config/aws.ts",
        content: `const AWS_KEY = "AKIAIOSFODNN7EXAMPLE";`,
      },
    ]);
    const findings = await runPreflight(repo);
    const awsFinding = findings.find(
      (f) => f.finding_type === "exposed_secret" && f.file_path === "src/config/aws.ts",
    );
    expect(awsFinding).toBeDefined();
    expect(awsFinding?.severity).toBe("high");
  });

  it("populates file_path, description, remediation, and knowledge_check_question", async () => {
    const repo = makeRepoWithFiles([
      {
        path: "config/secrets.ts",
        content: `const token = "ghp_AAABBBCCC12345678901234567890abc";`,
      },
    ]);
    const findings = await runPreflight(repo);
    const f = findings[0];
    expect(f).toBeDefined();
    expect(f?.file_path).toBe("config/secrets.ts");
    expect(typeof f?.description).toBe("string");
    expect(typeof f?.remediation).toBe("string");
    expect(typeof f?.knowledge_check_question).toBe("string");
    expect(f?.description.length).toBeGreaterThan(0);
    expect(f?.remediation.length).toBeGreaterThan(0);
    expect(f?.knowledge_check_question.length).toBeGreaterThan(0);
  });

  it("returns an empty array for a clean file", async () => {
    const repo = makeRepoWithFiles([
      { path: "src/index.ts", content: `console.log("Hello world");` },
    ]);
    const findings = await runPreflight(repo);
    expect(findings).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Finding type: unsafe_config
// ─────────────────────────────────────────────────────────────────────────────

describe("runPreflight — unsafe_config", () => {
  it("detects a hard-coded env fallback for a sensitive variable", async () => {
    const repo = makeRepoWithFiles([
      {
        path: "src/config/database.ts",
        content: `const pass = process.env.DB_PASSWORD ?? 'default-pass';`,
      },
    ]);
    const findings = await runPreflight(repo);
    const cf = findings.find((f) => f.finding_type === "unsafe_config");
    expect(cf).toBeDefined();
    expect(cf?.severity).toBe("medium");
    expect(cf?.file_path).toBe("src/config/database.ts");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Finding type: insecure_pattern
// ─────────────────────────────────────────────────────────────────────────────

describe("runPreflight — insecure_pattern", () => {
  it("detects rejectUnauthorized: false", async () => {
    const repo = makeRepoWithFiles([
      {
        path: "src/http.ts",
        content: `const agent = new https.Agent({ rejectUnauthorized: false });`,
      },
    ]);
    const findings = await runPreflight(repo);
    const f = findings.find((f) => f.finding_type === "insecure_pattern");
    expect(f).toBeDefined();
    expect(f?.severity).toBe("high");
    expect(f?.description).toMatch(/rejectUnauthorized/i);
  });

  it("detects chmod 777", async () => {
    const repo = makeRepoWithFiles([
      { path: "scripts/deploy.sh", content: `chmod 777 /var/app/uploads` },
    ]);
    const findings = await runPreflight(repo);
    const f = findings.find((f) => f.finding_type === "insecure_pattern");
    expect(f).toBeDefined();
    expect(f?.severity).toBe("medium");
  });

  it("detects verify=False (Python)", async () => {
    const repo = makeRepoWithFiles([
      {
        path: "src/client.py",
        content: `response = requests.get(url, verify=False)`,
      },
    ]);
    const findings = await runPreflight(repo);
    const f = findings.find((f) => f.finding_type === "insecure_pattern");
    expect(f).toBeDefined();
    expect(f?.severity).toBe("high");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Finding type: unsafe_input
// ─────────────────────────────────────────────────────────────────────────────

describe("runPreflight — unsafe_input", () => {
  it("detects SQL string concatenation with req.body", async () => {
    const repo = makeRepoWithFiles([
      {
        path: "src/routes/userRoutes.ts",
        content: `const query = "SELECT * FROM users WHERE id = " + req.body.id;`,
      },
    ]);
    const findings = await runPreflight(repo);
    const f = findings.find((f) => f.finding_type === "unsafe_input");
    expect(f).toBeDefined();
    expect(f?.severity).toBe("high");
  });

  it("detects eval() with user input", async () => {
    const repo = makeRepoWithFiles([
      {
        path: "src/utils.ts",
        content: `const result = eval(req.query.expr);`,
      },
    ]);
    const findings = await runPreflight(repo);
    const f = findings.find((f) => f.finding_type === "unsafe_input");
    expect(f).toBeDefined();
    expect(f?.severity).toBe("high");
    expect(f?.description).toMatch(/eval/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Finding type: dependency_concern
// ─────────────────────────────────────────────────────────────────────────────

describe("runPreflight — dependency_concern", () => {
  it("detects a shell-execution dependency in package.json", async () => {
    const repo = makeRepoWithFiles([
      {
        path: "package.json",
        content: `{ "dependencies": { "shelljs": "^0.8.5", "express": "^4.18.0" } }`,
      },
    ]);
    const findings = await runPreflight(repo);
    const f = findings.find((f) => f.finding_type === "dependency_concern");
    expect(f).toBeDefined();
    expect(f?.severity).toBe("medium");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Deduplication
// ─────────────────────────────────────────────────────────────────────────────

describe("runPreflight — deduplication", () => {
  it("does not return duplicate findings for the same file and type", async () => {
    const repo = makeRepoWithFiles([
      {
        path: "src/config/db.ts",
        // Two lines that could each match the same pattern
        content: `
          const a = process.env.DB_PASS ?? 'fallback-1';
          const b = process.env.DB_TOKEN ?? 'fallback-2';
        `,
      },
    ]);
    const findings = await runPreflight(repo);
    const cfFindings = findings.filter(
      (f) => f.file_path === "src/config/db.ts" && f.finding_type === "unsafe_config",
    );
    // Should be at most 1 per (file, type) pair after deduplication
    expect(cfFindings.length).toBe(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AI enrichment
// ─────────────────────────────────────────────────────────────────────────────

describe("runPreflight — AI enrichment", () => {
  it("enriches high-severity findings when enrichWithAI=true", async () => {
    const repo = makeRepoWithFiles([
      {
        path: "config/aws.ts",
        content: `const key = "AKIAIOSFODNN7EXAMPLE";`,
      },
    ]);
    const findings = await runPreflight(repo, {
      enrichWithAI: true,
      repoDigest: "REPOSITORY: https://github.com/test/repo",
    });
    const enriched = findings.find((f) => f.ai_enriched === true);
    expect(enriched).toBeDefined();
    expect(enriched?.description).toBe("AI-enriched risk summary");
  });

  it("returns unenriched findings when enrichWithAI=false (default)", async () => {
    const repo = makeRepoWithFiles([
      { path: "config/aws.ts", content: `const key = "AKIAIOSFODNN7EXAMPLE";` },
    ]);
    const findings = await runPreflight(repo);
    const enriched = findings.filter((f) => f.ai_enriched === true);
    expect(enriched.length).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Demo repository — intentional finding
// ─────────────────────────────────────────────────────────────────────────────

describe("demo repository — intentional security finding", () => {
  beforeEach(() => clearDemoCache());

  it("produces at least one finding from the synthetic demo repo", async () => {
    const demoRepo = loadDemoRepo();
    const findings = await runPreflight(demoRepo);
    expect(findings.length).toBeGreaterThan(0);
  });

  it("flags the hard-coded credential in src/config/database.ts", async () => {
    const demoRepo = loadDemoRepo();
    const findings = await runPreflight(demoRepo);
    const dbFinding = findings.find(
      (f) => f.file_path === "src/config/database.ts",
    );
    expect(dbFinding).toBeDefined();
    expect(dbFinding?.severity === "high" || dbFinding?.severity === "medium").toBe(true);
  });

  it("finding includes a non-empty remediation message", async () => {
    const demoRepo = loadDemoRepo();
    const findings = await runPreflight(demoRepo);
    const dbFinding = findings.find(
      (f) => f.file_path === "src/config/database.ts",
    );
    expect(dbFinding?.remediation.length).toBeGreaterThan(0);
  });

  it("finding includes a knowledge check question", async () => {
    const demoRepo = loadDemoRepo();
    const findings = await runPreflight(demoRepo);
    const dbFinding = findings.find(
      (f) => f.file_path === "src/config/database.ts",
    );
    expect(dbFinding?.knowledge_check_question.length).toBeGreaterThan(0);
    expect(dbFinding?.knowledge_check_question).toMatch(/\?$/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Pre-Contribution Security Check
// ─────────────────────────────────────────────────────────────────────────────

describe("runPreContributionCheck", () => {
  const baseRepo = makeRepoWithFiles([
    {
      path: "src/config/database.ts",
      content: `const DB_PASSWORD = process.env.DB_PASSWORD ?? 'dev-only-do-not-use';`,
    },
    { path: "src/routes/userRoutes.ts", content: `router.get('/', handler);` },
  ]);

  it("includes scope disclaimer in result", () => {
    const result = runPreContributionCheck(
      ["src/routes/userRoutes.ts"],
      ["tests/user.test.ts"],
      baseRepo,
      "Add input validation to user routes",
    );
    expect(result.scope_disclaimer).toMatch(/existing repository files/i);
    expect(result.scope_disclaimer).toMatch(/No developer-submitted code was reviewed/i);
  });

  it("detects unsafe_config when a security-sensitive file is in relevant_files", () => {
    const result = runPreContributionCheck(
      ["src/config/database.ts"],
      [],
      baseRepo,
      "Update database configuration",
    );
    const configFinding = result.findings.find(
      (f) => f.file_path === "src/config/database.ts",
    );
    expect(configFinding).toBeDefined();
  });

  it("reports no findings for a clean, non-sensitive relevant file", () => {
    const cleanRepo = makeRepoWithFiles([
      { path: "src/utils/helpers.ts", content: `export const add = (a: number, b: number) => a + b;` },
    ]);
    const result = runPreContributionCheck(
      ["src/utils/helpers.ts"],
      ["tests/helpers.test.ts"],
      cleanRepo,
      "Add a multiply helper function",
    );
    expect(result.findings).toHaveLength(0);
  });

  it("flags a risky keyword in the task description", () => {
    const result = runPreContributionCheck(
      ["src/utils.ts"],
      [],
      baseRepo,
      "Use eval() to process user-provided math expressions",
    );
    const descFinding = result.findings.find(
      (f) => f.file_path === "(task description)",
    );
    expect(descFinding).toBeDefined();
    expect(descFinding?.severity).toBe("medium");
  });

  it("sets tests_identified=true when related_tests is non-empty", () => {
    const result = runPreContributionCheck(
      ["src/routes/userRoutes.ts"],
      ["tests/user.test.ts"],
      baseRepo,
      "Add error handling to user routes",
    );
    expect(result.tests_identified).toBe(true);
    expect(result.related_tests).toContain("tests/user.test.ts");
  });

  it("sets tests_identified=false when related_tests is empty", () => {
    const result = runPreContributionCheck(
      ["src/routes/userRoutes.ts"],
      [],
      baseRepo,
      "Add error handling to user routes",
    );
    expect(result.tests_identified).toBe(false);
  });

  it("summary includes no-obvious-issue message when findings are empty", () => {
    const cleanRepo = makeRepoWithFiles([
      { path: "src/utils.ts", content: `export const greet = () => "hello";` },
    ]);
    const result = runPreContributionCheck(
      ["src/utils.ts"],
      ["tests/utils.test.ts"],
      cleanRepo,
      "Add a farewell function",
    );
    expect(result.summary).toContain("No obvious issue");
  });

  it("summary mentions test files when identified", () => {
    const result = runPreContributionCheck(
      ["src/routes/userRoutes.ts"],
      ["tests/user.test.ts"],
      baseRepo,
      "Add pagination",
    );
    expect(result.summary).toContain("tests/user.test.ts");
  });

  it("only checks files in the relevant_files list", () => {
    // src/config/database.ts has findings but is NOT in relevant_files
    const result = runPreContributionCheck(
      ["src/routes/userRoutes.ts"],
      [],
      baseRepo,
      "Update user routes",
    );
    const dbFinding = result.findings.find(
      (f) => f.file_path === "src/config/database.ts",
    );
    expect(dbFinding).toBeUndefined();
  });
});
