// ─────────────────────────────────────────────────────────────────────────────
// Shared TypeScript interfaces used by both client and server.
// ─────────────────────────────────────────────────────────────────────────────

/** Standard API response envelope */
export interface ApiResponse<T> {
  data: T | null;
  error: string | null;
}

/** Health check response */
export interface HealthResponse {
  status: "ok";
}

// ─────────────────────────────────────────────────────────────────────────────
// Repository / GitHub types
// ─────────────────────────────────────────────────────────────────────────────

/** A single entry in the repository file tree */
export interface TreeEntry {
  path: string;
  type: "blob" | "tree";
  size?: number;
}

/** Raw file content fetched from the repository */
export interface FileContent {
  path: string;
  content: string;
}

/** All data fetched from (or bundled as) a repository */
export interface RepoData {
  /** Canonical GitHub URL, e.g. https://github.com/owner/repo */
  github_url: string;
  owner: string;
  name: string;
  default_branch: string;
  description: string | null;
  language: string | null;
  stars: number;
  forks: number;
  topics: string[];
  /** Full flat file tree (up to 200 entries after truncation) */
  tree: TreeEntry[];
  /** README content (may be truncated) */
  readme: string | null;
  /** package.json / requirements.txt / pom.xml / go.mod content if present */
  configFiles: FileContent[];
  /** Whether this data came from the bundled fixture */
  isDemo: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Analyzer types
// ─────────────────────────────────────────────────────────────────────────────

export type FileRole =
  | "entry_point"
  | "source"
  | "config"
  | "test"
  | "docs"
  | "other";

/** A classified file with its detected role */
export interface ClassifiedFile {
  path: string;
  role: FileRole;
  reason: string;
}

/** The condensed repository digest used as AI prompt context */
export interface RepoDigest {
  /** Plain-text digest string, max ~3 500 tokens */
  text: string;
  /** The top important files identified during analysis */
  importantFiles: ClassifiedFile[];
  /** Estimated character count of the digest text */
  charCount: number;
}
