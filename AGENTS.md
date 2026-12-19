# CodeRamp — Agent Context

> This file provides persistent project context for IBM Bob IDE across sessions.
> Update the "Current phase" section after each implementation phase completes.

## Product

**Name:** CodeRamp
**Tagline:** "Learn the codebase. Prove you understand it. Ship safely."
**Type:** Web application for adaptive developer onboarding

## Core concept

CodeRamp transforms an unfamiliar public GitHub repository into a guided, adaptive
onboarding experience. It teaches, checks, identifies gaps, re-teaches, and then
guides the developer toward a first contribution with a security-aware readiness report.

Three pillars:
1. **Adaptive Codebase Learning Loop** — assesses → detects gaps → teaches → re-assesses
2. **Vibe-Coder Safety Guard** — Security Preflight + Pre-Contribution Security Check
3. **AI Codebase Mentor** — grounded conversational mentor with Mermaid diagrams + file evidence

## Plan file

Full implementation plan: `bobonboard-final-plan.md`

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite + TypeScript + Tailwind CSS |
| Backend | Node.js + Express + TypeScript |
| Database | SQLite via `better-sqlite3` |
| AI | IBM watsonx.ai Chat API (`POST /ml/v1/text/chat?version=2024-05-31`) |
| Auth (AI) | IBM IAM bearer token (server-side only, never in browser) |
| Monorepo | npm workspaces: `client/`, `server/`, `shared/` |
| Testing | Vitest (root-level, covers both client and server) |

## Workspace layout

```
coderamp/
├── client/          React + Vite frontend
├── server/          Express API backend
├── shared/          Shared TypeScript types
├── tests/           Vitest test suite
│   ├── server/
│   └── client/
├── docs/            Architecture, API, security, demo docs
├── bob_sessions/    IBM Bob task-session evidence (screenshots per phase)
├── package.json     Workspace root
├── tsconfig.base.json
├── vitest.config.ts
├── .env.example
└── AGENTS.md        ← this file
```

## Environment variables (see .env.example)

| Variable | Purpose |
|---|---|
| `PORT` | Express server port (default: 3001) |
| `WATSONX_API_KEY` | IBM Cloud IAM API key |
| `WATSONX_PROJECT_ID` | watsonx.ai project ID |
| `WATSONX_URL` | watsonx.ai service URL (region-specific) |
| `WATSONX_MODEL_ID` | Foundation model ID (default: ibm/granite-3-8b-instruct) |
| `GITHUB_TOKEN` | Optional GitHub PAT for higher rate limits |
| `DB_PATH` | SQLite file path (default: ./coderamp.db) |
| `USE_DEMO` | Set to "true" to use fixture data, bypass external APIs |

## Key API routes (planned)

- `POST /api/repo/analyze` — analyze a GitHub repository
- `POST /api/mentor/:sessionId/message` — send a mentor message
- `POST /api/learning/:sessionId/check` — generate a knowledge-check question
- `POST /api/learning/:sessionId/answer` — submit an answer
- `GET /api/learning/:sessionId/gaps` — retrieve knowledge-gap map
- `POST /api/security/:repoId/preflight` — run Security Preflight
- `POST /api/security/:sessionId/contribution-check` — Pre-Contribution Security Check
- `POST /api/contribution/:sessionId/generate` — generate first-contribution task
- `GET /api/readiness/:sessionId/report` — retrieve Readiness Report

## Readiness transition rules

`CONTRIBUTION_READY` requires ALL THREE:
- Every required concept score >= 70 (repository_structure, architecture, routing, authentication, business_logic, testing, security)
- Overall average score >= 80
- No unresolved critical gaps

## Bundled demo repository

`coderamp-demo-app` — a synthetic repository created for CodeRamp.
Located at: `server/fixtures/sample-repo.json`
All data is fictional and non-sensitive.

## Current phase

**Phase 9C — Premium Product UI/UX Pass** ✅ COMPLETE

## Phase completion log

| Phase | Status | Notes |
|---|---|---|
| Phase 1 — Scaffold | ✅ complete | npm workspaces, Vite+Express, Tailwind, health endpoint, Vitest |
| Phase 2 — Database | ✅ complete | SQLite via better-sqlite3, all schema tables |
| Phase 3 — GitHub + Analyzer | ✅ complete | GitHub API, repo digest |
| Phase 4 — watsonx.ai + Prompts | ✅ complete | prompt library, watsonxService |
| Phase 5 — Security Service | ✅ complete | Vibe-Coder Safety Guard |
| Phase 6 — Knowledge + Learning | ✅ complete | concept scores, gap tracking |
| Phase 7 — Express Routes | ✅ complete | all API routes |
| Phase 8 — React Frontend | ✅ complete | React 18 + Vite + Tailwind UI |
| Phase 9 — Integration + Demo | ✅ complete | demo fixture, integration tests |
| Phase 9A — Gemini Provider | ✅ complete | geminiService, aiProvider abstraction, 338 tests pass |
| Phase 10 — Testing Pass | ⬜ pending | |
| Phase 11 — Docs + Deliverables | ⬜ pending | |
