import { describe, it, expect } from "vitest";
import {
  classifyFile,
  selectImportantFiles,
  buildDigest,
} from "../../server/services/analyzerService.js";
import { loadDemoRepo, clearDemoCache } from "../../server/services/demoService.js";
import type { RepoData } from "../../shared/src/types.js";

// ─────────────────────────────────────────────────────────────────────────────
// Minimal RepoData factory for tests
// ─────────────────────────────────────────────────────────────────────────────

function makeRepo(paths: string[], extras: Partial<RepoData> = {}): RepoData {
  return {
    github_url: "https://github.com/test/repo",
    owner: "test",
    name: "repo",
    default_branch: "main",
    description: "Test repository",
    language: "TypeScript",
    stars: 0,
    forks: 0,
    topics: [],
    tree: paths.map((p) => ({ path: p, type: "blob" as const })),
    readme: null,
    configFiles: [],
    isDemo: false,
    ...extras,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// classifyFile
// ─────────────────────────────────────────────────────────────────────────────

describe("classifyFile", () => {
  it("classifies src/index.ts as entry_point", () => {
    expect(classifyFile("src/index.ts").role).toBe("entry_point");
  });

  it("classifies index.ts (root) as entry_point", () => {
    expect(classifyFile("index.ts").role).toBe("entry_point");
  });

  it("classifies src/main.ts as entry_point", () => {
    expect(classifyFile("src/main.ts").role).toBe("entry_point");
  });

  it("classifies package.json as config", () => {
    expect(classifyFile("package.json").role).toBe("config");
  });

  it("classifies tsconfig.json as config", () => {
    expect(classifyFile("tsconfig.json").role).toBe("config");
  });

  it("classifies .env.example as config", () => {
    expect(classifyFile(".env.example").role).toBe("config");
  });

  it("classifies tests/app.test.ts as test", () => {
    expect(classifyFile("tests/app.test.ts").role).toBe("test");
  });

  it("classifies app.spec.ts as test", () => {
    expect(classifyFile("app.spec.ts").role).toBe("test");
  });

  it("classifies __tests__/foo.ts as test", () => {
    expect(classifyFile("__tests__/foo.ts").role).toBe("test");
  });

  it("classifies README.md as docs", () => {
    expect(classifyFile("README.md").role).toBe("docs");
  });

  it("classifies CHANGELOG.md as docs", () => {
    expect(classifyFile("CHANGELOG.md").role).toBe("docs");
  });

  it("classifies src/services/userService.ts as source", () => {
    expect(classifyFile("src/services/userService.ts").role).toBe("source");
  });

  it("classifies a .py file as source", () => {
    expect(classifyFile("app/main.py").role).toBe("source");
  });

  it("classifies an image as other", () => {
    expect(classifyFile("assets/logo.png").role).toBe("other");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// selectImportantFiles
// ─────────────────────────────────────────────────────────────────────────────

describe("selectImportantFiles", () => {
  it("puts entry points before source files", () => {
    const repo = makeRepo([
      "src/services/userService.ts",
      "src/index.ts",
      "package.json",
    ]);
    const files = selectImportantFiles(repo);
    expect(files[0]?.role).toBe("entry_point");
  });

  it("respects the maxFiles limit", () => {
    const paths = Array.from({ length: 30 }, (_, i) => `src/module${i}.ts`);
    const repo = makeRepo(paths);
    const files = selectImportantFiles(repo, 5);
    expect(files.length).toBe(5);
  });

  it("only includes blob paths present in the tree", () => {
    const repo = makeRepo(["src/index.ts", "README.md"]);
    const files = selectImportantFiles(repo);
    const paths = files.map((f) => f.path);
    expect(paths).toContain("src/index.ts");
    expect(paths).toContain("README.md");
    expect(files.length).toBe(2);
  });

  it("orders config before docs before test before source", () => {
    const repo = makeRepo([
      "src/services/userService.ts",  // source (not an entry-point match)
      "tests/app.test.ts",
      "README.md",
      "package.json",
    ]);
    const files = selectImportantFiles(repo);
    const roles = files.map((f) => f.role);
    const configIdx = roles.indexOf("config");
    const docsIdx = roles.indexOf("docs");
    const testIdx = roles.indexOf("test");
    const sourceIdx = roles.indexOf("source");
    expect(configIdx).toBeGreaterThanOrEqual(0);
    expect(docsIdx).toBeGreaterThanOrEqual(0);
    expect(testIdx).toBeGreaterThanOrEqual(0);
    expect(sourceIdx).toBeGreaterThanOrEqual(0);
    expect(configIdx).toBeLessThan(docsIdx);
    expect(docsIdx).toBeLessThan(testIdx);
    expect(testIdx).toBeLessThan(sourceIdx);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// buildDigest
// ─────────────────────────────────────────────────────────────────────────────

describe("buildDigest", () => {
  it("returns a non-empty digest string", () => {
    const repo = makeRepo(["src/index.ts", "package.json", "README.md"]);
    const digest = buildDigest(repo);
    expect(digest.text.length).toBeGreaterThan(0);
  });

  it("includes the repository URL in the digest", () => {
    const repo = makeRepo(["src/index.ts"]);
    const digest = buildDigest(repo);
    expect(digest.text).toContain("https://github.com/test/repo");
  });

  it("includes README excerpt when readme is provided", () => {
    const repo = makeRepo(["README.md"], { readme: "# My Project\n\nGreat project." });
    const digest = buildDigest(repo);
    expect(digest.text).toContain("My Project");
  });

  it("does not include README when readme is null", () => {
    const repo = makeRepo(["src/index.ts"], { readme: null });
    const digest = buildDigest(repo);
    expect(digest.text).not.toContain("README EXCERPT");
  });

  it("includes config file content", () => {
    const repo = makeRepo(["package.json"], {
      configFiles: [{ path: "package.json", content: '{"name":"my-app"}' }],
    });
    const digest = buildDigest(repo);
    expect(digest.text).toContain("my-app");
  });

  it("stays within the 14000 character limit", () => {
    // Create a repo with a very long README to test truncation
    const longReadme = "A".repeat(20_000);
    const repo = makeRepo(
      Array.from({ length: 150 }, (_, i) => `src/file${i}.ts`),
      { readme: longReadme },
    );
    const digest = buildDigest(repo);
    expect(digest.charCount).toBeLessThanOrEqual(14_000);
  });

  it("exposes importantFiles in the result", () => {
    const repo = makeRepo(["src/index.ts", "package.json"]);
    const digest = buildDigest(repo);
    expect(digest.importantFiles.length).toBeGreaterThan(0);
  });

  it("reports accurate charCount", () => {
    const repo = makeRepo(["src/index.ts"]);
    const digest = buildDigest(repo);
    expect(digest.charCount).toBe(digest.text.length);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Demo fixture / demoService
// ─────────────────────────────────────────────────────────────────────────────

describe("demoService — sample-repo.json fixture", () => {
  it("loads without error", () => {
    clearDemoCache();
    expect(() => loadDemoRepo()).not.toThrow();
  });

  it("returns isDemo = true", () => {
    clearDemoCache();
    const repo = loadDemoRepo();
    expect(repo.isDemo).toBe(true);
  });

  it("has the required RepoData shape", () => {
    clearDemoCache();
    const repo = loadDemoRepo();
    expect(repo.github_url).toBeTruthy();
    expect(repo.owner).toBeTruthy();
    expect(repo.name).toBeTruthy();
    expect(Array.isArray(repo.tree)).toBe(true);
    expect(Array.isArray(repo.configFiles)).toBe(true);
    expect(Array.isArray(repo.topics)).toBe(true);
  });

  it("has a non-empty file tree", () => {
    clearDemoCache();
    const repo = loadDemoRepo();
    expect(repo.tree.length).toBeGreaterThan(0);
  });

  it("has a README", () => {
    clearDemoCache();
    const repo = loadDemoRepo();
    expect(repo.readme).toBeTruthy();
  });

  it("contains the intentional security demo file", () => {
    clearDemoCache();
    const repo = loadDemoRepo();
    const securityFile = repo.configFiles.find(
      (f) => f.path === "src/config/database.ts",
    );
    expect(securityFile).toBeDefined();
    expect(securityFile?.content).toContain("dev-only-do-not-use");
  });

  it("produces a valid digest when analyzed", () => {
    clearDemoCache();
    const repo = loadDemoRepo();
    const digest = buildDigest(repo);
    expect(digest.charCount).toBeLessThanOrEqual(14_000);
    expect(digest.importantFiles.length).toBeGreaterThan(0);
    expect(digest.text).toContain("coderamp-demo-app");
  });
});
