# Phase 7 — Express API Routes
## Bob Task Session Evidence

**Date:** Phase 7 implementation session  
**Bob Mode:** Agent mode  
**Phase goal:** Wire existing services into clean REST API endpoints

---

## Route Files (all pre-implemented, verified and tested)

All 7 route files existed from a prior session. This session:
1. Verified all routes were correct and matched the plan spec
2. Verified `server/src/index.ts` correctly registers all routers
3. Wrote comprehensive route tests for all 6 route groups (plus repo GET routes)
4. Fixed 4 test failures in `repo.test.ts` (UNIQUE constraint on `github_url` when running multiple analyze calls — fixed via unique URL counter in mock)

### Route inventory

| File | Routes | Notes |
|---|---|---|
| `server/routes/repo.ts` | POST /analyze, GET /:id, GET /:id/architecture, GET /:id/important-files, GET /:id/setup | Uses `asyncRoute` wrapper; parallel AI calls for architecture + setup |
| `server/routes/session.ts` | POST /, GET /:id, PATCH /:id/state | Creates session + initialises concepts |
| `server/routes/mentor.ts` | POST /:id/message, GET /:id/history | Routes to LEARN/CHECK/CONTRIBUTE handlers |
| `server/routes/learning.ts` | POST /:id/check, POST /:id/answer, GET /:id/gaps, GET /:id/progress | Calls mentorService + knowledgeService |
| `server/routes/security.ts` | POST /:id/preflight, GET /:id/findings, POST /:id/check-answer, POST /:id/contribution-check | Demo-scoped preflight; pre-contribution check uses saved task |
| `server/routes/contribution.ts` | POST /:id/generate, GET /:id/task | Validates generated task before returning |
| `server/routes/readiness.ts` | GET /:id/report | Always regenerates to reflect latest scores |

### Response envelope
All routes return `{ data: ..., error: null }` or `{ data: null, error: "message" }`.

### Error handling
- `asyncRoute()` wrapper propagates all async errors to `errorHandler` middleware
- `errorHandler` returns `{ data: null, error: message }` with correct HTTP status code
- 400 for missing required fields, 404 for unknown IDs

---

## Test Files Written

| File | Tests | Coverage |
|---|---|---|
| `tests/server/routes/repo.test.ts` | 8 | POST analyze (400/200/demo/fields), GET repo (200/404), GET important-files (200/404) |
| `tests/server/routes/mentor.test.ts` | 7 | POST message (400 missing/blank/404/200/envelope), GET history (200/404) |
| `tests/server/routes/learning.test.ts` | 9 | POST check (200/404), POST answer (400/400/404), GET gaps (200/404), GET progress (200/404) |
| `tests/server/routes/security.test.ts` | 11 | POST preflight (200 demo/400 live/404), GET findings (200 demo/live/404), POST check-answer (400/200/404), POST contribution-check (200/404) |
| `tests/server/routes/contribution.test.ts` | 5 | POST generate (200/404), GET task (200/404 no-task/404 unknown) |
| `tests/server/routes/readiness.test.ts` | 5 | GET report (READY/LEARNING/404/envelope/conceptScores) |

---

## Test Results

```
Test Files  16 passed (16)
      Tests  258 passed (258)
   Duration  1.15s
```

**Previous total:** 213 tests (Phases 1–6)  
**Phase 7 additions:** 45 new route tests  
**All existing tests preserved.**

---

## TypeScript

```
tsc -p tsconfig.json --noEmit   (server workspace) → 0 errors
```

---

## Server Startup Verification

```
GET http://localhost:3099/api/health → HTTP 200 {"status":"ok"}
```

---

## Bob Capabilities Demonstrated

| Capability | How used |
|---|---|
| **Agent mode** | Inspected all existing route files; identified missing test coverage; wrote 45 tests across 6 route groups |
| **File investigation tools** | Read all 7 route files, middleware, schema, shared types to understand contracts before writing tests |
| **Test debugging** | Identified UNIQUE constraint failure in repo.test.ts (same `github_url` across test calls); fixed with per-call unique URL counter in mock |
| **TypeScript validation** | Ran `npm run typecheck --workspace=server` → 0 errors |
| **Server verification** | Started server with `node --import tsx/esm src/index.ts`; confirmed `/api/health` returns 200 |
| **Minimal change discipline** | Did not rewrite or modify any route files; only added test files |
