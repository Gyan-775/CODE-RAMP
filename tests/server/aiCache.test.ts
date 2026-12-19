import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAiCache, createAiCacheKey, withAiCache } from "../../server/services/aiCache.js";

describe("aiCache", () => {
  beforeEach(() => clearAiCache());

  it("hits, expires, and deduplicates entries", async () => {
    const factory = vi.fn().mockResolvedValue("value");
    const key = createAiCacheKey("nvidia", "model", "setup", "digest");
    await expect(withAiCache(key, factory, 20)).resolves.toBe("value");
    await expect(withAiCache(key, factory, 20)).resolves.toBe("value");
    expect(factory).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => setTimeout(resolve, 25));
    await withAiCache(key, factory, 20);
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it("shares concurrent work for the same key", async () => {
    let release!: (value: string) => void;
    const factory = vi.fn().mockReturnValue(new Promise<string>((resolve) => { release = resolve; }));
    const key = createAiCacheKey("nvidia", "model", "architecture", "digest");
    const first = withAiCache(key, factory);
    const second = withAiCache(key, factory);
    release("shared");
    await expect(Promise.all([first, second])).resolves.toEqual(["shared", "shared"]);
    expect(factory).toHaveBeenCalledTimes(1);
  });
});
