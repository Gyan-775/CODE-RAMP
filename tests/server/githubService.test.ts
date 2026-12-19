import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  fetchRepoData,
  parseGitHubUrl,
  GitHubServiceError,
  clearGitHubCache,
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

function makeErrorResponse(
  status: number,
  headers: Record<string, string> = {},
  body: unknown = {},
): Response {
  return {
    ok: false,
    status,
    headers: new Headers(headers),
    clone() {
      return this;
    },
    json: () => Promise.resolve(body),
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
  clearGitHubCache();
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

  it("parses a repository page URL with extra path segments", () => {
    const r = parseGitHubUrl("https://github.com/Adia12528/Kramik_Ai_blockchain_project/actions");
    expect(r).toEqual({ owner: "Adia12528", repo: "Kramik_Ai_blockchain_project" });
  });

  it("ignores query strings and hashes on a repository page URL", () => {
    const r = parseGitHubUrl("https://github.com/expressjs/express/issues?q=is%3Aopen#top");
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
    const previous = process.env["GITHUB_TOKEN"];
    delete process.env["GITHUB_TOKEN"];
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
    expect(mockFetch.mock.calls[0]?.[1]?.headers).not.toHaveProperty("Authorization");
    if (previous === undefined) delete process.env["GITHUB_TOKEN"];
    else process.env["GITHUB_TOKEN"] = previous;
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
    mockFetch.mockResolvedValueOnce(makeErrorResponse(403, {
      "x-ratelimit-remaining": "0",
      "x-ratelimit-reset": `${Math.floor(Date.now() / 1000) + 60}`,
    }));
    await expect(fetchRepoData("some", "repo")).rejects.toMatchObject({
      kind: "rate_limit",
      statusCode: 403,
    });
  });

  it("uses the configured token and GitHub API headers for every request", async () => {
    const previous = process.env["GITHUB_TOKEN"];
    process.env["GITHUB_TOKEN"] = "test-token";
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(MOCK_META))
      .mockResolvedValueOnce(makeOkResponse(MOCK_TREE))
      .mockResolvedValueOnce(makeOkResponse(MOCK_README))
      .mockResolvedValueOnce(makeOkResponse(MOCK_PKG));

    await fetchRepoData("expressjs", "express");

    expect(mockFetch).toHaveBeenCalledTimes(4);
    for (const [url, init] of mockFetch.mock.calls) {
      expect(url).toContain("api.github.com");
      expect(init.headers).toMatchObject({
        Authorization: "Bearer test-token",
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      });
    }
    if (previous === undefined) delete process.env["GITHUB_TOKEN"];
    else process.env["GITHUB_TOKEN"] = previous;
  });

  it("retries public repository requests without an invalid configured token", async () => {
    const previous = process.env["GITHUB_TOKEN"];
    process.env["GITHUB_TOKEN"] = "invalid-token";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockFetch
      .mockResolvedValueOnce(makeErrorResponse(401))
      .mockResolvedValueOnce(makeOkResponse(MOCK_META))
      .mockResolvedValueOnce(makeOkResponse(MOCK_TREE))
      .mockResolvedValueOnce(makeOkResponse(MOCK_README))
      .mockResolvedValueOnce(makeOkResponse(MOCK_PKG));

    try {
      const data = await fetchRepoData("expressjs", "express");
      expect(data.owner).toBe("expressjs");
      expect(mockFetch).toHaveBeenCalledTimes(5);
      expect(mockFetch.mock.calls[0]?.[1]?.headers).toMatchObject({
        Authorization: "Bearer invalid-token",
      });
      for (const [, init] of mockFetch.mock.calls.slice(1)) {
        expect(init.headers).not.toHaveProperty("Authorization");
      }
      expect(warn).toHaveBeenCalledOnce();
    } finally {
      warn.mockRestore();
      if (previous === undefined) delete process.env["GITHUB_TOKEN"];
      else process.env["GITHUB_TOKEN"] = previous;
    }
  });

  it("reports an authentication error when GitHub rejects an unauthenticated request", async () => {
    const previous = process.env["GITHUB_TOKEN"];
    delete process.env["GITHUB_TOKEN"];
    mockFetch.mockResolvedValueOnce(makeErrorResponse(401));

    try {
      await expect(fetchRepoData("some", "repo")).rejects.toMatchObject({
        kind: "authentication",
        statusCode: 502,
      });
    } finally {
      if (previous === undefined) delete process.env["GITHUB_TOKEN"];
      else process.env["GITHUB_TOKEN"] = previous;
    }
  });

  it("distinguishes secondary limits and exposes safe retry timing", async () => {
    mockFetch.mockResolvedValueOnce(makeErrorResponse(403, {
      "retry-after": "30",
    }, { message: "You have exceeded a secondary rate limit." }));

    await expect(fetchRepoData("some", "repo")).rejects.toMatchObject({
      kind: "secondary_rate_limit",
      retryAfterSeconds: 30,
    });
  });

  it("reuses a successful repository fetch within the cache TTL", async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(MOCK_META))
      .mockResolvedValueOnce(makeOkResponse(MOCK_TREE))
      .mockResolvedValueOnce(makeOkResponse(MOCK_README))
      .mockResolvedValueOnce(makeOkResponse(MOCK_PKG));

    await fetchRepoData("expressjs", "express");
    await fetchRepoData("expressjs", "express");
    expect(mockFetch).toHaveBeenCalledTimes(4);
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
