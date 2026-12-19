/**
 * POST /api/repo/analyze      — analyze a GitHub URL or trigger demo mode
 * GET  /api/repo/:repoId      — get repository summary
 * GET  /api/repo/:repoId/architecture     — AI architecture section
 * GET  /api/repo/:repoId/important-files  — classified important files
 * GET  /api/repo/:repoId/setup            — setup guide
 */

import { Router } from "express";
import { randomUUID } from "node:crypto";
import {
  upsertRepository,
  getRepository,
  getRepositoryByGithubUrl,
  createSession,
} from "../db/database.js";
import { parseGitHubUrl, fetchRepoData } from "../services/githubService.js";
import { loadDemoRepo } from "../services/demoService.js";
import {
  buildDigest,
  selectImportantFiles,
} from "../services/analyzerService.js";
import { runPreflight } from "../services/securityService.js";
import {
  buildArchitecturePrompt,
  buildSetupPrompt,
  TOKEN_BUDGETS,
} from "../services/promptLibrary.js";
import { chat, configuredProvider } from "../services/aiProvider.js";
import { initConceptsForSession } from "../services/knowledgeService.js";
import { asyncRoute } from "../middleware/errorHandler.js";
import type { RepoData, RepoDigest } from "../../shared/src/types.js";
import { validateText } from "../middleware/security.js";
import { createAiCacheKey, withAiCache } from "../services/aiCache.js";

const router = Router();

// ── helpers ───────────────────────────────────────────────────────────────────
interface ArchitectureResult {
  summary: string;
  layers: string[];
  diagram: string | null;
}

interface SetupResult {
  steps: string[];
  prerequisites: string[];
  notes: string | null;
}

function useAiAnalysis(): boolean {
  return process.env["AI_ANALYZE_INSIGHTS"] === "true";
}

function deterministicArchitecture(digest: RepoDigest): ArchitectureResult {
  const files = digest.text
    .match(/(?:^|\n)\s{2}([^\s\n]+)\s+\[(?:entry_point|config|source|test|docs|other)\]/g)
    ?.slice(0, 8)
    .map((line) => line.trim().replace(/\s+\[.*$/, "")) ?? [];
  return {
    summary: "Architecture overview generated from the repository tree and metadata.",
    layers: [
      files.length > 0 ? `Entry points and configuration: ${files.slice(0, 3).join(", ")}` : "Entry points and configuration",
      "Application source and service modules",
      "Tests and documentation",
    ],
    diagram: null,
  };
}

function deterministicSetup(digest: RepoDigest): SetupResult {
  const usesNpm = /package\.json/i.test(digest.text);
  return {
    prerequisites: [usesNpm ? "Node.js (see package.json for the supported version)" : "See the repository documentation for prerequisites"],
    steps: [
      usesNpm ? "Install dependencies with `npm install`." : "Install the dependencies required by the repository.",
      "Review the repository README and environment example files.",
      "Run the documented test command before making changes.",
    ],
    notes: "AI enrichment is disabled during initial analysis to keep loading fast and avoid unnecessary provider usage.",
  };
}

async function generateArchitecture(digest: RepoDigest, isDemo: boolean) {
  if (isDemo || !useAiAnalysis()) {
    if (!isDemo) return deterministicArchitecture(digest);
    return {
      summary: "Demo app: Express + React full-stack with PostgreSQL.",
      layers: [
        "Client — React 18 + TypeScript SPA",
        "API — Express REST routes",
        "Service Layer — business logic",
        "Database — PostgreSQL",
      ],
      diagram:
        "graph TD\n  A[React Client] --> B[Express API]\n  B --> C[Service Layer]\n  C --> D[(PostgreSQL)]",
    } as ArchitectureResult;
  }
  const key = createAiCacheKey(
    configuredProvider(),
    process.env["AI_MODEL"] ?? process.env["NVIDIA_MODEL"] ?? process.env["GEMINI_MODEL"] ?? process.env["WATSONX_MODEL_ID"] ?? "default",
    "architecture",
    digest.text,
  );
  return withAiCache(
    key,
    () => chat<ArchitectureResult>(buildArchitecturePrompt(digest.text), { maxNewTokens: TOKEN_BUDGETS.architecture }),
  );
}

async function generateSetup(digest: RepoDigest, isDemo: boolean) {
  if (isDemo || !useAiAnalysis()) {
    if (!isDemo) return deterministicSetup(digest);
    return {
      prerequisites: ["Node.js 18+", "PostgreSQL 14+"],
      steps: [
        "Run `npm install`",
        "Copy `.env.example` to `.env` and fill in DB credentials",
        "Run `npm run db:migrate`",
        "Run `npm run dev` to start both client and server",
      ],
      notes: null,
    } as SetupResult;
  }
  const key = createAiCacheKey(
    configuredProvider(),
    process.env["AI_MODEL"] ?? process.env["NVIDIA_MODEL"] ?? process.env["GEMINI_MODEL"] ?? process.env["WATSONX_MODEL_ID"] ?? "default",
    "setup",
    digest.text,
  );
  return withAiCache(
    key,
    () => chat<SetupResult>(buildSetupPrompt(digest.text), { maxNewTokens: TOKEN_BUDGETS.setup }),
  );
}

// ── POST /api/repo/analyze ────────────────────────────────────────────────────
router.post(
  "/analyze",
  asyncRoute(async (req, res) => {
    const { url, demo } = req.body as { url?: string; demo?: boolean };
    const useDemo = demo === true || process.env["USE_DEMO"] === "true";

    // ── Load raw repo data ──────────────────────────────────────────────────
    let repoData: RepoData;
    if (useDemo) {
      repoData = loadDemoRepo();
    } else {
      if (!validateText(url, 500)) {
        res.status(400).json({ data: null, error: "url is required" });
        return;
      }
      const { owner, repo } = parseGitHubUrl(url);
      repoData = await fetchRepoData(owner, repo);
    }

    // ── Build digest + classify files ────────────────────────────────────────
    const digest = buildDigest(repoData);
    const importantFiles = selectImportantFiles(repoData);

    // ── Persist repository row ───────────────────────────────────────────────
    const existingRepository = getRepositoryByGithubUrl(repoData.github_url);
    const repoId = existingRepository?.id ?? randomUUID();
    upsertRepository({
      id: repoId,
      github_url: repoData.github_url,
      owner: repoData.owner,
      name: repoData.name,
      default_branch: repoData.default_branch ?? null,
      description: repoData.description ?? null,
      language: repoData.language ?? null,
      stars: repoData.stars ?? 0,
      digest: JSON.stringify(digest),
      analyzed_at: Math.floor(Date.now() / 1000),
      is_demo: useDemo ? 1 : 0,
    });

    // ── Generate architecture + setup via AI ─────────────────────────────────
    // Keep provider calls sequential: Gemini can return transient 503s when
    // multiple long generation requests for the same repository start together.
    const architecture = await generateArchitecture(digest, useDemo);
    const setup = await generateSetup(digest, useDemo);

    // ── Create onboarding session ─────────────────────────────────────────────
    const sessionId = randomUUID();
    const now = Math.floor(Date.now() / 1000);
    createSession({
      id: sessionId,
      repository_id: repoId,
      created_at: now,
      updated_at: now,
      mentor_state: "LEARN",
      overall_status: "LEARNING",
    });

    // ── Initialise knowledge concepts ─────────────────────────────────────────
    initConceptsForSession(sessionId);

    // ── Run security preflight ────────────────────────────────────────────────
    const securityFindings = await runPreflight(repoData, { enrichWithAI: false });

    res.json({
      data: {
        repoId,
        sessionId,
        repo: {
          owner: repoData.owner,
          name: repoData.name,
          description: repoData.description,
          language: repoData.language,
          stars: repoData.stars,
          defaultBranch: repoData.default_branch,
          url: repoData.github_url,
        },
        overview: digest.text,
        architecture,
        setup,
        importantFiles,
        securityFindings,
        isDemo: useDemo,
      },
      error: null,
    });
  })
);

// ── GET /api/repo/:repoId ─────────────────────────────────────────────────────
router.get(
  "/:repoId",
  asyncRoute(async (req, res) => {
    const { repoId } = req.params as { repoId: string };
    const repo = getRepository(repoId);
    if (!repo) {
      res.status(404).json({ data: null, error: "Repository not found" });
      return;
    }
    res.json({ data: repo, error: null });
  })
);

// ── GET /api/repo/:repoId/architecture ───────────────────────────────────────
router.get(
  "/:repoId/architecture",
  asyncRoute(async (req, res) => {
    const { repoId } = req.params as { repoId: string };
    const repo = getRepository(repoId);
    if (!repo || !repo.digest) {
      res.status(404).json({ data: null, error: "Repository not found" });
      return;
    }
    const digest = JSON.parse(repo.digest) as RepoDigest;
    const architecture = await generateArchitecture(digest, repo.is_demo === 1);
    res.json({ data: { architecture }, error: null });
  })
);

// ── GET /api/repo/:repoId/important-files ────────────────────────────────────
router.get(
  "/:repoId/important-files",
  asyncRoute(async (req, res) => {
    const { repoId } = req.params as { repoId: string };
    const repo = getRepository(repoId);
    if (!repo || !repo.digest) {
      res.status(404).json({ data: null, error: "Repository not found" });
      return;
    }
    const digest = JSON.parse(repo.digest) as RepoDigest;
    res.json({ data: { importantFiles: digest.importantFiles }, error: null });
  })
);

// ── GET /api/repo/:repoId/setup ───────────────────────────────────────────────
router.get(
  "/:repoId/setup",
  asyncRoute(async (req, res) => {
    const { repoId } = req.params as { repoId: string };
    const repo = getRepository(repoId);
    if (!repo || !repo.digest) {
      res.status(404).json({ data: null, error: "Repository not found" });
      return;
    }
    const digest = JSON.parse(repo.digest) as RepoDigest;
    const setup = await generateSetup(digest, repo.is_demo === 1);
    res.json({ data: { setup }, error: null });
  })
);

export default router;
