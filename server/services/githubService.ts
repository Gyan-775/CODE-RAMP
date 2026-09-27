/**
 * server/services/githubService.ts
 *
 * Fetches public GitHub repository data via the GitHub REST API v3.
 * Returns a typed RepoData object.
 *
 * GitHub API docs: https://docs.github.com/en/rest
 * All endpoints used here are public — no OAuth scope required.
 */

import type { RepoData, TreeEntry, FileContent } from "../../shared/src/types.js";

const GITHUB_API = "https://api.github.com";
const MAX_TREE_ENTRIES = 200;
const MAX_README_CHARS = 3000;

/** Config filenames to look for in the repository root */
const CONFIG_FILENAMES = [
  "package.json",
  "requirements.txt",
  "pom.xml",
  "go.mod",
  "Cargo.toml",
  "pyproject.toml",
  "build.gradle",
  "composer.json",
];

// ─────────────────────────────────────────────────────────────────────────────
// Error types
// ─────────────────────────────────────────────────────────────────────────────

export class GitHubServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
  ) {
    super(message);
    this.name = "GitHubServiceError";
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Internal helpers
// ─────────────────────────────────────────────────────────────────────────────

function buildHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "CodeRamp/1.0",
  };
  const token = process.env["GITHUB_TOKEN"];
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

async function ghFetch(url: string): Promise<Response> {
  const res = await fetch(url, { headers: buildHeaders() });
  if (!res.ok) {
    if (res.status === 404) {
      throw new GitHubServiceError(
        `Repository not found: ${url}`,
        404,
      );
    }
    if (res.status === 403 || res.status === 429) {
      throw new GitHubServiceError(
        `GitHub API rate limit exceeded. Set GITHUB_TOKEN to increase limits.`,
        res.status,
      );
    }
    throw new GitHubServiceError(
      `GitHub API error ${res.status} for ${url}`,
      res.status,
    );
  }
  return res;
}

/** Fetch and base64-decode a file's content from the GitHub contents API */
async function fetchFileContent(
  owner: string,
  repo: string,
  path: string,
): Promise<string | null> {
  try {
    const res = await ghFetch(
      `${GITHUB_API}/repos/${owner}/${repo}/contents/${encodeURIComponent(path)}`,
    );
    const data = (await res.json()) as {
      content?: string;
      encoding?: string;
    };
    if (data.encoding === "base64" && data.content) {
      return Buffer.from(data.content.replace(/\n/g, ""), "base64").toString(
        "utf8",
      );
    }
    return null;
  } catch {
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Parse a GitHub URL into owner and repo name.
 * Accepts: https://github.com/owner/repo or owner/repo shorthand.
 */
export function parseGitHubUrl(input: string): { owner: string; repo: string } {
  const trimmed = input.trim().replace(/\.git$/, "");
  const match =
    trimmed.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/?$/) ??
    trimmed.match(/^([^/]+)\/([^/]+)$/);
  if (!match?.[1] || !match[2]) {
    throw new GitHubServiceError(
      `Invalid GitHub URL: "${input}". Expected https://github.com/owner/repo`,
    );
  }
  return { owner: match[1], repo: match[2] };
}

/**
 * Fetch all relevant data for a public GitHub repository.
 * Runs metadata, tree, README, and config-file fetches in parallel.
 */
export async function fetchRepoData(
  owner: string,
  repo: string,
): Promise<RepoData> {
  // ── Metadata ───────────────────────────────────────────────────────────────
  const metaRes = await ghFetch(`${GITHUB_API}/repos/${owner}/${repo}`);
  const meta = (await metaRes.json()) as {
    description?: string | null;
    language?: string | null;
    stargazers_count?: number;
    forks_count?: number;
    topics?: string[];
    default_branch?: string;
  };

  const defaultBranch = meta.default_branch ?? "main";

  // ── File tree + README (parallel) ──────────────────────────────────────────
  const [treeRes, readmeRaw] = await Promise.all([
    ghFetch(
      `${GITHUB_API}/repos/${owner}/${repo}/git/trees/${defaultBranch}?recursive=1`,
    ),
    fetchFileContent(owner, repo, "README.md").catch(() => null),
  ]);

  const treeData = (await treeRes.json()) as {
    tree?: Array<{ path?: string; type?: string; size?: number }>;
  };

  // Flatten and truncate tree
  const rawEntries = treeData.tree ?? [];
  const tree: TreeEntry[] = rawEntries
    .filter((e) => e.path !== undefined && e.type !== undefined)
    .map((e) =>
      e.size !== undefined
        ? { path: e.path as string, type: e.type as "blob" | "tree", size: e.size }
        : { path: e.path as string, type: e.type as "blob" | "tree" }
    )
    .slice(0, MAX_TREE_ENTRIES);

  // ── Config files ───────────────────────────────────────────────────────────
  // Find which config files exist at the tree root level, then fetch them.
  const rootPaths = new Set(
    tree.filter((e) => e.type === "blob" && !e.path.includes("/")).map((e) => e.path),
  );

  const configFilesToFetch = CONFIG_FILENAMES.filter((f) => rootPaths.has(f));

  const configResults = await Promise.all(
    configFilesToFetch.map(async (filename): Promise<FileContent | null> => {
      const content = await fetchFileContent(owner, repo, filename);
      if (!content) return null;
      return { path: filename, content };
    }),
  );

  const configFiles: FileContent[] = configResults.filter(
    (r): r is FileContent => r !== null,
  );

  return {
    github_url: `https://github.com/${owner}/${repo}`,
    owner,
    name: repo,
    default_branch: defaultBranch,
    description: meta.description ?? null,
    language: meta.language ?? null,
    stars: meta.stargazers_count ?? 0,
    forks: meta.forks_count ?? 0,
    topics: meta.topics ?? [],
    tree,
    readme: readmeRaw
      ? readmeRaw.slice(0, MAX_README_CHARS)
      : null,
    configFiles,
    isDemo: false,
  };
}
