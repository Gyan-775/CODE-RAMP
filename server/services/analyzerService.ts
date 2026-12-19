/**
 * server/services/analyzerService.ts
 *
 * Classifies repository files by role and builds a condensed digest
 * for use as AI prompt context (target: <= 3,500 tokens / ~14,000 chars).
 */

import type {
  RepoData,
  ClassifiedFile,
  FileRole,
  RepoDigest,
} from "../../shared/src/types.js";

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

/** Approximate character limit for the digest (3,500 tokens × ~4 chars/token) */
const DIGEST_CHAR_LIMIT = 14_000;

/** Maximum number of important files to include in the digest */
const MAX_IMPORTANT_FILES = 15;

/** Maximum README characters included in digest */
const README_DIGEST_CHARS = 1_500;

/** Maximum content characters per config file in digest */
const CONFIG_DIGEST_CHARS = 800;

const IGNORED_PATH_PARTS = new Set([".git", "node_modules", "dist", "build", "coverage"]);
const IGNORED_FILENAMES = new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
]);

function isRelevantPath(path: string): boolean {
  const parts = path.split("/");
  return !parts.some((part) => IGNORED_PATH_PARTS.has(part)) &&
    !IGNORED_FILENAMES.has(parts[parts.length - 1] ?? "") &&
    !/\.(png|jpe?g|gif|webp|ico|pdf|zip|tar|gz|woff2?|ttf|mp4|mov)$/i.test(path);
}

// ─────────────────────────────────────────────────────────────────────────────
// File classification rules
// ─────────────────────────────────────────────────────────────────────────────

const ENTRY_POINT_PATTERNS = [
  /^(src\/)?index\.[jt]sx?$/,
  /^(src\/)?main\.[jt]sx?$/,
  /^(src\/)?app\.[jt]sx?$/,
  /^(src\/)?server\.[jt]sx?$/,
  /^(app|main|server)\.[jt]sx?$/,
  /^index\.py$/,
  /^main\.py$/,
  /^app\.py$/,
  /^cmd\/main\.go$/,
  /^main\.go$/,
];

const CONFIG_PATTERNS = [
  /^package\.json$/,
  /^requirements\.txt$/,
  /^pom\.xml$/,
  /^go\.mod$/,
  /^Cargo\.toml$/,
  /^pyproject\.toml$/,
  /^tsconfig.*\.json$/,
  /^\.env\.example$/,
  /^vite\.config\.[jt]sx?$/,
  /^webpack\.config\.[jt]sx?$/,
  /^jest\.config\.[jt]sx?$/,
  /^vitest\.config\.[jt]sx?$/,
  /^docker-compose\.ya?ml$/,
  /^Dockerfile$/,
  /^\.github\//,
  /^(config|conf)\//,
  /^src\/config\//,
];

const TEST_PATTERNS = [
  /\.(test|spec)\.[jt]sx?$/,
  /^tests?\//,
  /^__tests__\//,
  /^spec\//,
  /_test\.(go|py|rb)$/,
  /Test\.(java|kt)$/,
];

const DOCS_PATTERNS = [
  /^README(\.md)?$/i,
  /^CHANGELOG(\.md)?$/i,
  /^CONTRIBUTING(\.md)?$/i,
  /^LICENSE(\.md)?$/i,
  /^docs?\//i,
  /\.md$/,
];

// ─────────────────────────────────────────────────────────────────────────────
// File role classifier
// ─────────────────────────────────────────────────────────────────────────────

export function classifyFile(path: string): { role: FileRole; reason: string } {
  if (ENTRY_POINT_PATTERNS.some((p) => p.test(path))) {
    return { role: "entry_point", reason: "Application entry point" };
  }
  if (TEST_PATTERNS.some((p) => p.test(path))) {
    return { role: "test", reason: "Test file" };
  }
  if (CONFIG_PATTERNS.some((p) => p.test(path))) {
    return { role: "config", reason: "Configuration file" };
  }
  if (DOCS_PATTERNS.some((p) => p.test(path))) {
    return { role: "docs", reason: "Documentation" };
  }
  if (/\.[jt]sx?$/.test(path) || /\.(py|go|java|rb|rs|cs|cpp|c)$/.test(path)) {
    return { role: "source", reason: "Source file" };
  }
  return { role: "other", reason: "Other file" };
}

// ─────────────────────────────────────────────────────────────────────────────
// Important file selector
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Priority order for roles when selecting important files.
 * Lower number = higher priority.
 */
const ROLE_PRIORITY: Record<FileRole, number> = {
  entry_point: 0,
  config: 1,
  docs: 2,
  test: 3,
  source: 4,
  other: 5,
};

/**
 * Classify all blob files and return the top N by role priority,
 * validating every path against the actual tree.
 */
export function selectImportantFiles(
  repoData: RepoData,
  maxFiles = MAX_IMPORTANT_FILES,
): ClassifiedFile[] {
  const treePathSet = new Set(
    repoData.tree.filter((e) => e.type === "blob" && isRelevantPath(e.path)).map((e) => e.path),
  );

  const classified: ClassifiedFile[] = [];

  for (const entry of repoData.tree) {
    if (entry.type !== "blob" || !isRelevantPath(entry.path)) continue;
    // Double-check path exists in tree (guards against stale data)
    if (!treePathSet.has(entry.path)) continue;

    const { role, reason } = classifyFile(entry.path);
    classified.push({ path: entry.path, role, reason });
  }

  // Sort: role priority first, then alphabetically within each role
  classified.sort((a, b) => {
    const pd = ROLE_PRIORITY[a.role] - ROLE_PRIORITY[b.role];
    return pd !== 0 ? pd : a.path.localeCompare(b.path);
  });

  return classified.slice(0, maxFiles);
}

// ─────────────────────────────────────────────────────────────────────────────
// Digest builder
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Build a condensed plain-text digest of the repository for use as AI context.
 * Stays within DIGEST_CHAR_LIMIT characters.
 */
export function buildDigest(repoData: RepoData): RepoDigest {
  const importantFiles = selectImportantFiles(repoData);
  const sections: string[] = [];

  // ── Repository header ─────────────────────────────────────────────────────
  sections.push(
    [
      `REPOSITORY: ${repoData.github_url}`,
      `Language: ${repoData.language ?? "unknown"}`,
      `Stars: ${repoData.stars}`,
      repoData.description ? `Description: ${repoData.description}` : "",
      repoData.topics.length > 0
        ? `Topics: ${repoData.topics.join(", ")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );

  // ── Important files ───────────────────────────────────────────────────────
  const fileLines = importantFiles
    .map((f) => `  ${f.path} [${f.role}] — ${f.reason}`)
    .join("\n");
  sections.push(`IMPORTANT FILES:\n${fileLines}`);

  // ── File tree overview (blob paths only, max 100) ─────────────────────────
  const blobPaths = repoData.tree
    .filter((e) => e.type === "blob" && isRelevantPath(e.path))
    .map((e) => `  ${e.path}`)
    .slice(0, 100)
    .join("\n");
  sections.push(`FILE TREE (first 100 files):\n${blobPaths}`);

  // ── README excerpt ────────────────────────────────────────────────────────
  if (repoData.readme) {
    const excerpt = repoData.readme.slice(0, README_DIGEST_CHARS);
    sections.push(`README EXCERPT:\n${excerpt}`);
  }

  // ── Config files ──────────────────────────────────────────────────────────
  if (repoData.configFiles.length > 0) {
    const configSection = repoData.configFiles
      .map((f) => {
        const truncated = f.content.slice(0, CONFIG_DIGEST_CHARS);
        const note =
          f.content.length > CONFIG_DIGEST_CHARS ? "\n...(truncated)" : "";
        return `--- ${f.path} ---\n${truncated}${note}`;
      })
      .join("\n\n");
    sections.push(`CONFIG FILES:\n${configSection}`);
  }

  // ── Assemble and truncate ─────────────────────────────────────────────────
  let fullText = sections.join("\n\n---\n\n");

  if (fullText.length > DIGEST_CHAR_LIMIT) {
    fullText = fullText.slice(0, DIGEST_CHAR_LIMIT) + "\n\n...(digest truncated)";
  }

  return {
    text: fullText,
    importantFiles,
    charCount: fullText.length,
  };
}
