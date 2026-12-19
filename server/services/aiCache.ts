import { createHash } from "node:crypto";

interface CacheEntry {
  expiresAt: number;
  value: unknown;
}

const entries = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();
const MAX_ENTRIES = 100;
const DEFAULT_TTL_MS = 5 * 60_000;

export function createAiCacheKey(
  provider: string,
  model: string,
  operation: string,
  input: unknown,
): string {
  return createHash("sha256")
    .update(JSON.stringify({ version: 1, provider, model, operation, input }))
    .digest("hex");
}

export function clearAiCache(): void {
  entries.clear();
  inFlight.clear();
}

export async function withAiCache<T>(
  key: string,
  factory: () => Promise<T>,
  ttlMs = DEFAULT_TTL_MS,
): Promise<T> {
  const now = Date.now();
  const cached = entries.get(key);
  if (cached && cached.expiresAt > now) return cached.value as T;
  if (cached) entries.delete(key);

  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;

  const request = factory()
    .then((value) => {
      if (entries.size >= MAX_ENTRIES) {
        const oldest = entries.keys().next().value;
        if (oldest) entries.delete(oldest);
      }
      entries.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    })
    .finally(() => {
      inFlight.delete(key);
    });
  inFlight.set(key, request);
  return request;
}
