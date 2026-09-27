# Phase 9 — Integration, Optimization & Demo Hardening

## Status: COMPLETE

---

## Validation Results

### TypeScript Check
```
npm run typecheck
✓ Base tsconfig (server + shared)  — 0 errors
✓ @coderamp/client                 — 0 errors
✓ @coderamp/server                 — 0 errors
```

### Test Suite
```
npm test
22 test files passed
317 tests passed  (0 failed)
  — 299 existing tests (all preserved)
  — 18 new Phase 9 integration tests
```

### Production Build
```
npm run build
✓ client  — vite build succeeded
✓ server  — tsc compilation succeeded
Warnings: mermaid chunk size (expected — third-party diagram library, not a bug)
```

---

## watsonx Configuration Behavior

### Runtime behavior — server startup
- Server starts successfully with or without watsonx credentials.
- When any of `WATSONX_API_KEY`, `WATSONX_PROJECT_ID`, `WATSONX_URL`, `WATSONX_MODEL_ID`
  are absent or set to placeholder values, the server emits a `console.warn` advisory
  listing the missing variables and directing the operator to `.env.example`.
- The server does **NOT** crash on startup due to missing credentials.
- Missing-credential errors are thrown as `WatsonxError` only at the moment an AI
  operation is actually attempted (`getToken()` / `callChatApi()`).

### Credential handling
- All four watsonx variables are server-side only (`server/services/watsonxService.ts`).
- No credential is logged, exposed in API responses, or sent to the browser.
- `.env.example` contains safe placeholder values for all four variables.
- IAM token caching, refresh buffer, and retry behavior are unchanged.

### Missing-credential scenario
- `WatsonxError` is thrown with a message that includes the variable name and
  instructions to copy `.env.example` to `.env`.
- The Express error handler converts this to a `{ data: null, error: "..." }` 500
  response. The error message is user-visible but contains no secrets.
- The UI renders an `ErrorBanner` with a retry option.

### Real credentials
- Not available in this environment.
- Live watsonx AI calls (`handleLearnMessage`, `generateCheckQuestion`, `evaluateAnswer`,
  `generateContributionTask`) require real `WATSONX_API_KEY` + `WATSONX_PROJECT_ID`.
- All these paths are covered by mocked unit tests.
- Demo mode (non-AI paths: repo analysis, security scan, readiness report) works
  without credentials.

---

## Integration Issues Found & Fixed

### A. MentorPage CHECK-mode answer routing (critical fix)
**Problem:** In CHECK mode the UI sent answers to `/api/mentor/:id/message` which
requires `questionId` in the body — it was missing, causing 400 errors.
**Fix:** Tracked `activeQuestionId` in state; CHECK-mode submissions now go to
`/api/learning/:id/answer` (the `submitAnswer` client function) with the correct
`questionId`. After evaluation, the next question is automatically fetched.

### B. `apiFetch` network error handling
**Problem:** A failed `fetch()` (server down) threw an unhandled exception; a
non-JSON HTTP response caused a parse error with no user-visible message.
**Fix:** Wrapped `fetch()` and `res.json()` in try/catch with clear error messages.

### C. Session stale-state after browser refresh
**Problem:** `localStorage`-restored sessions were never validated against the server;
stale sessions silently caused 404s on all subsequent API calls.
**Fix:** `SessionContext` now calls `GET /api/session/:id` on mount; clears state if
the session no longer exists, or syncs the latest `mentor_state` if it does.

### D. Server startup configuration check
**Problem:** Missing watsonx credentials produced no guidance until an AI operation
was attempted.
**Fix:** Added startup check in `server/src/index.ts` that warns on missing variables
with the exact variable names and a pointer to `.env.example`.

### E. TypeScript base config excluded wrong paths
**Problem:** `tsconfig.base.json` had no `exclude` for `client/` or `tests/client/`,
so `npm run typecheck` tried to type-check `.tsx` files without JSX settings.
**Fix:** Added `"client"`, `"tests/client"`, and `"vitest.config.ts"` to the base
tsconfig `exclude` list. Client files are properly type-checked by their own
`client/tsconfig.json` (via `npm run typecheck --workspace=client`).

### F. `SessionContext.tsx` `.then()` type annotation
**Problem:** `.then((body: { data: ... }) => ...)` is not valid under
`exactOptionalPropertyTypes` — `fetch().json()` returns `Promise<unknown>`.
**Fix:** Changed parameter to `(raw: unknown)` and narrowed with a cast.

---

## Optimization / Hardening Changes

| Area | Change |
|---|---|
| Duplicate submission | `sendMessage` guards against double-submit with `loading` check |
| Loading state | Send button shows `…` while loading |
| CHECK mode UX | Input disabled when no active question; "Next Question" button shown |
| Sidebar workflow | Numbered steps (1–7) make the onboarding flow explicit |
| Dashboard nav | Added "Security →" quick-link alongside "Start Learning →" |
| Sidebar session indicator | Color-coded dot for LEARN/CHECK/CONTRIBUTE state |

---

## Security

- `WATSONX_API_KEY` never appears in frontend code, API responses, or logs.
- `SECURITY_DISCLAIMER` remains intact and does not claim 100% security.
- Repository URL validation (`isValidGitHubUrl`) unchanged.
- Pre-contribution security check correctly scoped to existing repo files only.

---

## Demo Flow Verified (local server, no live watsonx credentials)

Steps that work without real credentials (demo mode):
1. Open CodeRamp → Home page loads
2. Click "Use Demo Repository" → analyze succeeds (fixture-based, no GitHub token needed)
3. Dashboard shows: architecture layers, important files, setup guide, security summary
4. Security page shows findings with disclaimer
5. Readiness page shows report structure
6. Contribution page shows "Generate Task" button

Steps requiring real watsonx credentials (not available in this environment):
- AI Mentor free-form Q&A (LEARN mode)
- Knowledge check question generation (CHECK mode)
- Answer evaluation
- Contribution task generation (AI path)

All AI-dependent paths are covered by mocked tests in the test suite.

---

## Files Changed in Phase 9

| File | Change |
|---|---|
| `client/src/pages/MentorPage.tsx` | CHECK-mode answer routing fix; `activeQuestionId` state; `getNextQuestion`; loading guard; disabled states |
| `client/src/api/client.ts` | Network error + non-JSON response handling in `apiFetch` |
| `client/src/context/SessionContext.tsx` | Session validation on mount; `sessionValid` state; type annotation fix |
| `client/src/components/Sidebar.tsx` | Numbered workflow steps; state color indicator |
| `client/src/pages/DashboardPage.tsx` | Added "Security →" quick nav button |
| `server/src/index.ts` | Startup configuration check for watsonx env vars |
| `tsconfig.base.json` | Exclude `client`, `tests/client`, `vitest.config.ts` from base TS check |
| `tests/server/phase09-integration.test.ts` | 18 new Phase 9 integration tests |
