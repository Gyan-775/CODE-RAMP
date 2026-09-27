import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  fetchRepoData,
  parseGitHubUrl,
  GitHubServiceError,
} from "../../server/services/githubService.js";

// ─────────────────────────────────────────────────────────────────────────────
// Mock global fetch so no real HTTP calls are made
// ─────────────────────────────────────────────────────────────────────────────

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

function makeOkResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: () => Promise.resolve(body),
  } as unknown as Response;
}

function makeErrorResponse(status: number): Response {
  return {
    ok: false,
    status,
    json: () => Promise.resolve({}),
  } as unknown as Response;
}

// Fixture metadata returned by GitHub API
const MOCK_META = {
  description: "A test repo",
  language: "TypeScript",
  stargazers_count: 10,
  forks_count: 2,
  topics: ["typescript", "test"],
  default_branch: "main",
};

// Fixture tree
const MOCK_TREE = {
  tree: [
    { path: "README.md", type: "blob", size: 100 },
    { path: "package.json", type: "blob", size: 200 },
    { path: "src", type: "tree" },
    { path: "src/index.ts", type: "blob", size: 300 },
    { path: "src/app.ts", type: "blob", size: 250 },
    { path: "tests/app.test.ts", type: "blob", size: 180 },
  ],
};

// Fixture README (base64 encoded "# Hello World")
const README_CONTENT = Buffer.from("# Hello World\n\nThis is a test repo.").toString("base64");
const MOCK_README = {
  content: README_CONTENT + "\n",
  encoding: "base64",
};

// Fixture package.json file
const PKG_CONTENT = Buffer.from('{"name":"test"}').toString("base64");
const MOCK_PKG = { content: PKG_CONTENT + "\n", encoding: "base64" };

beforeEach(() => {
  mockFetch.mockReset();
});

// ─────────────────────────────────────────────────────────────────────────────
// parseGitHubUrl
// ─────────────────────────────────────────────────────────────────────────────

describe("parseGitHubUrl", () => {
  it("parses a full https URL", () => {
    const r = parseGitHubUrl("https://github.com/expressjs/express");
    expect(r).toEqual({ owner: "expressjs", repo: "express" });
  });

  it("parses a URL with trailing slash", () => {
    const r = parseGitHubUrl("https://github.com/expressjs/express/");
    expect(r).toEqual({ owner: "expressjs", repo: "express" });
  });

  it("parses a URL with .git suffix", () => {
    const r = parseGitHubUrl("https://github.com/expressjs/express.git");
    expect(r).toEqual({ owner: "expressjs", repo: "express" });
  });

  it("parses owner/repo shorthand", () => {
    const r = parseGitHubUrl("expressjs/express");
    expect(r).toEqual({ owner: "expressjs", repo: "express" });
  });

  it("throws on an invalid URL", () => {
    expect(() => parseGitHubUrl("not-a-valid-url")).toThrow(GitHubServiceError);
  });

  it("throws on a non-GitHub URL", () => {
    expect(() => parseGitHubUrl("https://gitlab.com/foo/bar")).toThrow(
      GitHubServiceError,
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// fetchRepoData
// ─────────────────────────────────────────────────────────────────────────────

describe("fetchRepoData", () => {
  it("returns typed RepoData on success", async () => {
    // Call order: meta, tree, README, package.json
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(MOCK_META))      // metadata
      .mockResolvedValueOnce(makeOkResponse(MOCK_TREE))       // tree
      .mockResolvedValueOnce(makeOkResponse(MOCK_README))     // README
      .mockResolvedValueOnce(makeOkResponse(MOCK_PKG));       // package.json

    const data = await fetchRepoData("expressjs", "express");

    expect(data.owner).toBe("expressjs");
    expect(data.name).toBe("express");
    expect(data.language).toBe("TypeScript");
    expect(data.stars).toBe(10);
    expect(data.forks).toBe(2);
    expect(data.topics).toEqual(["typescript", "test"]);
    expect(data.default_branch).toBe("main");
    expect(data.isDemo).toBe(false);
  });

  it("includes tree entries up to MAX_TREE_ENTRIES", async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(MOCK_META))
      .mockResolvedValueOnce(makeOkResponse(MOCK_TREE))
      .mockResolvedValueOnce(makeOkResponse(MOCK_README))
      .mockResolvedValueOnce(makeOkResponse(MOCK_PKG));

    const data = await fetchRepoData("expressjs", "express");
    expect(data.tree.length).toBeGreaterThan(0);
    expect(data.tree[0]?.path).toBe("README.md");
  });

  it("decodes the README from base64", async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(MOCK_META))
      .mockResolvedValueOnce(makeOkResponse(MOCK_TREE))
      .mockResolvedValueOnce(makeOkResponse(MOCK_README))
      .mockResolvedValueOnce(makeOkResponse(MOCK_PKG));

    const data = await fetchRepoData("expressjs", "express");
    expect(data.readme).toContain("Hello World");
  });

  it("includes config files that exist in the tree root", async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(MOCK_META))
      .mockResolvedValueOnce(makeOkResponse(MOCK_TREE))
      .mockResolvedValueOnce(makeOkResponse(MOCK_README))
      .mockResolvedValueOnce(makeOkResponse(MOCK_PKG));

    const data = await fetchRepoData("expressjs", "express");
    expect(data.configFiles.some((f) => f.path === "package.json")).toBe(true);
    expect(data.configFiles[0]?.content).toContain("test");
  });

  it("handles a missing README gracefully (null readme)", async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(MOCK_META))
      .mockResolvedValueOnce(makeOkResponse(MOCK_TREE))
      .mockResolvedValueOnce(makeErrorResponse(404)) // README not found
      .mockResolvedValueOnce(makeOkResponse(MOCK_PKG));

    const data = await fetchRepoData("expressjs", "express");
    expect(data.readme).toBeNull();
  });

  it("throws GitHubServiceError on 404", async () => {
    mockFetch.mockResolvedValueOnce(makeErrorResponse(404));
    await expect(fetchRepoData("no-such-owner", "no-repo")).rejects.toThrow(
      GitHubServiceError,
    );
  });

  it("throws GitHubServiceError on 403 rate limit", async () => {
    mockFetch.mockResolvedValueOnce(makeErrorResponse(403));
    await expect(fetchRepoData("some", "repo")).rejects.toThrow(
      GitHubServiceError,
    );
  });

  it("sets canonical github_url", async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(MOCK_META))
      .mockResolvedValueOnce(makeOkResponse(MOCK_TREE))
      .mockResolvedValueOnce(makeOkResponse(MOCK_README))
      .mockResolvedValueOnce(makeOkResponse(MOCK_PKG));

    const data = await fetchRepoData("expressjs", "express");
    expect(data.github_url).toBe("https://github.com/expressjs/express");
  });
});
