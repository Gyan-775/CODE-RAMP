/**
 * server/services/githubService.ts
 *
 * Fetches public GitHub repository data via the GitHub REST API v3.
 * Returns a typed RepoData object.
 *
 * GitHub API docs: https://docs.github.com/en/rest
 * All endpoints used here are public â€” no OAuth scope required.
 */

import type { RepoData, TreeEntry, FileContent } from "../../shared/src/types.js";

const GITHUB_API = "https://api.github.com";
const MAX_TREE_ENTRIES = 200;
const MAX_README_CHARS = 3000;
const GITHUB_TIMEOUT_MS = 15_000;
const REPO_CACHE_TTL_MS = 60_000;
let configuredTokenRejected = false;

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

// -----------------------------------------------------------------------------
// Error types
// -----------------------------------------------------------------------------

export class GitHubServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly kind:
      | "not_found"
      | "rate_limit"
      | "secondary_rate_limit"
      | "authentication"
      | "authorization"
      | "transient"
      | "network"
      | "timeout"
      | "unknown" = "unknown",
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "GitHubServiceError";
  }
}

// -----------------------------------------------------------------------------
// Internal helpers
// -----------------------------------------------------------------------------

function buildHeaders(includeToken = true): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "CodeRamp/1.0",
  };
  const token = process.env["GITHUB_TOKEN"];
  if (includeToken && token && !configuredTokenRejected) {
    headers["Authorization"] = ["Bearer", token].join(" ");
  }
  return headers;
}

async function ghFetch(url: string, allowUnauthenticatedRetry = true): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GITHUB_TIMEOUT_MS);
  const sentToken = allowUnauthenticatedRetry &&
    Boolean(process.env["GITHUB_TOKEN"]) &&
    !configuredTokenRejected;
  let res: Response;
  try {
    res = await fetch(url, { headers: buildHeaders(sentToken), signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new GitHubServiceError("GitHub request timed out.", 504, "timeout");
    }
    throw new GitHubServiceError("Could not reach GitHub.", 502, "network");
  } finally {
    clearTimeout(timeout);
  }
  if (!res.ok) {
    if (res.status === 401 && sentToken) {
      if (!configuredTokenRejected) {
        console.warn("[GitHub] Configured token was rejected; retrying public repository requests without authentication.");
      }
      configuredTokenRejected = true;
      return ghFetch(url, false);
    }

    const remaining = res.headers.get("x-ratelimit-remaining");
    const retryAfterHeader = res.headers.get("retry-after");
    const resetHeader = res.headers.get("x-ratelimit-reset");
    const retryAfterSeconds = retryAfterHeader && Number.isFinite(Number(retryAfterHeader))
      ? Math.max(1, Number(retryAfterHeader))
      : resetHeader && Number.isFinite(Number(resetHeader))
        ? Math.max(1, Math.ceil(Number(resetHeader) - Date.now() / 1000))
        : undefined;
    const responseMessage = await res.clone().json().catch(() => null) as { message?: unknown } | null;
    const providerMessage = typeof responseMessage?.message === "string"
      ? responseMessage.message.toLowerCase()
      : "";

    if (res.status === 401) {
      throw new GitHubServiceError(
        "GitHub rejected the request. Verify that the repository is public and check GITHUB_TOKEN if configured.",
        502,
        "authentication",
      );
    }
    if (res.status === 404) {
      throw new GitHubServiceError(
        "Repository not found or inaccessible.",
        404,
        "not_found",
      );
    }
    if (res.status === 403 || res.status === 429) {
      const secondary = res.status === 429 ||
        providerMessage.includes("secondary rate limit") ||
        providerMessage.includes("abuse detection") ||
        Boolean(retryAfterHeader);
      if (remaining === "0" || secondary) {
        const waitMessage = retryAfterSeconds
          ? ` Retry after approximately ${retryAfterSeconds} seconds.`
          : "";
        throw new GitHubServiceError(
          `GitHub ${secondary ? "secondary" : "primary"} rate limit exceeded.${waitMessage}`,
          res.status,
          secondary ? "secondary_rate_limit" : "rate_limit",
          retryAfterSeconds,
        );
      }
      throw new GitHubServiceError(
        "GitHub denied access to this repository.",
        res.status,
        "authorization",
      );
    }
    throw new GitHubServiceError(
      `GitHub API request failed with status ${res.status}.`,
      res.status,
      res.status >= 500 ? "transient" : "unknown",
    );
  }
  return res;
}

const repoCache = new Map<string, { expiresAt: number; data: RepoData }>();

export function clearGitHubCache(): void {
  repoCache.clear();
  configuredTokenRejected = false;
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
  } catch (error) {
    if (error instanceof GitHubServiceError && error.kind === "not_found") {
      return null;
    }
    throw error;
  }
}

// -----------------------------------------------------------------------------
// Public API
// -----------------------------------------------------------------------------

/**
 * Parse a GitHub URL into owner and repo name.
 * Accepts repository pages such as https://github.com/owner/repo/actions
 * or owner/repo shorthand. Extra path segments, query strings, and hashes
 * are ignored because they identify a page within the repository.
 */
export function parseGitHubUrl(input: string): { owner: string; repo: string } {
  const trimmed = input.trim();
  let owner: string | undefined;
  let repo: string | undefined;

  const shorthandMatch = trimmed.match(/^([^/]+)\/([^/?#]+)$/);
  if (shorthandMatch) {
    owner = shorthandMatch[1];
    repo = shorthandMatch[2];
  } else {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol.toLowerCase() === "https:" &&
          parsed.hostname.toLowerCase() === "github.com") {
        const segments = parsed.pathname.split("/").filter(Boolean);
        owner = segments[0];
        repo = segments[1];
      }
    } catch {
      // Fall through to the standard validation error below.
    }
  }

  repo = repo?.replace(/\.git$/i, "");
  if (
    !owner ||
    !repo ||
    !/^[A-Za-z0-9-]+$/.test(owner) ||
    !/^[A-Za-z0-9._-]+$/.test(repo)
  ) {
    throw new GitHubServiceError(
      `Invalid GitHub URL: "${input}". Expected https://github.com/owner/repo`,
    );
  }
  return { owner, repo };
}

/**
 * Fetch all relevant data for a public GitHub repository.
 * Runs metadata, tree, README, and config-file fetches in parallel.
 */
export async function fetchRepoData(
  owner: string,
  repo: string,
): Promise<RepoData> {
  const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cached = repoCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.data;
  repoCache.delete(cacheKey);

  // â”€â”€ Metadata â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const metaRes = await ghFetch(
    `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
  );
  const meta = (await metaRes.json()) as {
    description?: string | null;
    language?: string | null;
    stargazers_count?: number;
    forks_count?: number;
    topics?: string[];
    default_branch?: string;
  };

  const defaultBranch = meta.default_branch ?? "main";

  // â”€â”€ File tree + README (parallel) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [treeRes, readmeRaw] = await Promise.all([
    ghFetch(
      `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`,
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

  // â”€â”€ Config files â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

  const result: RepoData = {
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
  repoCache.set(cacheKey, { expiresAt: Date.now() + REPO_CACHE_TTL_MS, data: result });
  return result;
}
