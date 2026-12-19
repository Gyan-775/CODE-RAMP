import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeRepo } from "../../client/src/api/client.js";

const repoUrl = "https://github.com/expressjs/express";

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: {}, error: null }), {
        headers: { "content-type": "application/json" },
      }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("repository API URL", () => {
  it("uses the configured backend origin for production analysis", async () => {
    vi.stubEnv("PROD", true);
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.test/");

    await analyzeRepo(repoUrl);

    expect(fetch).toHaveBeenCalledWith(
      "https://api.example.test/api/repo/analyze",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ url: repoUrl }),
      }),
    );
  });

  it("keeps local requests relative so the Vite proxy handles them", async () => {
    vi.stubEnv("PROD", false);
    vi.stubEnv("VITE_API_BASE_URL", "");

    await analyzeRepo(repoUrl);

    expect(fetch).toHaveBeenCalledWith(
      "/api/repo/analyze",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("fails clearly instead of sending production requests to the frontend host", async () => {
    vi.stubEnv("PROD", true);
    vi.stubEnv("VITE_API_BASE_URL", "");

    await expect(analyzeRepo(repoUrl)).rejects.toThrow("Set VITE_API_BASE_URL");
    expect(fetch).not.toHaveBeenCalled();
  });
});
