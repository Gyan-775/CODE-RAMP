/**
 * server/services/demoService.ts
 *
 * Loads the bundled coderamp-demo-app fixture as a RepoData object.
 * Used when USE_DEMO=true or when GitHub API is unavailable.
 */

import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { RepoData } from "../../shared/src/types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

let _cached: RepoData | null = null;

/**
 * Load the demo repository fixture.
 * Returns the same RepoData shape as githubService.fetchRepoData().
 * Result is cached after first load.
 */
export function loadDemoRepo(): RepoData {
  if (_cached) return _cached;

  const fixturePath = join(__dirname, "../fixtures/sample-repo.json");
  const raw = readFileSync(fixturePath, "utf8");
  // The fixture has an extra _attribution field; strip it before casting.
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { _attribution, ...rest } = parsed;
  _cached = rest as unknown as RepoData;
  return _cached;
}

/** Clear the in-memory cache (useful in tests). */
export function clearDemoCache(): void {
  _cached = null;
}
