# Phase 9A — Gemini AI Provider Integration

## Summary

This phase adds Google Gemini as the runtime AI provider for CodeRamp's AI Mentor.
IBM watsonx.ai credentials are not required for the local demo. The provider can be
switched back to watsonx at any time via a single environment variable.

---

## What Changed

### New Files

| File | Purpose |
|---|---|
| `server/services/geminiService.ts` | Gemini AI service using `@google/genai` SDK v2.24.0 |
| `server/services/aiProvider.ts` | Provider abstraction — routes `chat()` calls to the active provider |
| `tests/server/geminiService.test.ts` | 14 tests covering Gemini service |
| `tests/server/aiProvider.test.ts` | 7 tests covering provider routing |

### Modified Files

| File | Change |
|---|---|
| `server/services/mentorService.ts` | Import `chat` from `aiProvider.js` |
| `server/services/securityService.ts` | Import `chat` from `aiProvider.js` |
| `server/services/contributionService.ts` | Import `chat` from `aiProvider.js` |
| `server/routes/repo.ts` | Import `chat` from `aiProvider.js` |
| `.env.example` | Added `AI_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL` |
| `tests/server/mentorService.test.ts` | Added `aiProvider.js` mock |
| `tests/server/securityService.test.ts` | Added `aiProvider.js` mock |
| `tests/server/routes/mentor.test.ts` | Added `aiProvider.js` mock |
| `tests/server/routes/learning.test.ts` | Added `aiProvider.js` mock |
| `tests/server/routes/contribution.test.ts` | Added `aiProvider.js` mock |
| `tests/server/routes/repo.test.ts` | Added `aiProvider.js` mock |
| `tests/server/phase09-integration.test.ts` | Added `aiProvider.js` mock; updated error test to use `aiChat` |

### Unchanged

- `server/services/watsonxService.ts` — untouched, fully available as `AI_PROVIDER=watsonx`
- `server/services/promptLibrary.ts` — untouched, all prompts preserved
- All frontend files — untouched
- All business logic (learning, security, contribution, readiness) — untouched
- All readiness thresholds — untouched

---

## Provider Architecture

```
AI_PROVIDER=gemini  (default)
│
└─> server/services/aiProvider.ts
    └─> chat() → dynamic import → geminiService.ts → @google/genai SDK

AI_PROVIDER=watsonx
│
└─> server/services/aiProvider.ts
    └─> chat() → dynamic import → watsonxService.ts → IBM IAM + Chat API
```

The `chat<T>()` function exported by `aiProvider.ts` has an identical signature
to the original `watsonxService.chat<T>()`. All callers are drop-in compatible.

---

## Environment Variables

```env
# Active provider: gemini (default) or watsonx
AI_PROVIDER=gemini

# Google Gemini
GEMINI_API_KEY=<your-google-ai-studio-key>
GEMINI_MODEL=gemini-2.0-flash

# IBM watsonx.ai (optional — only needed if AI_PROVIDER=watsonx)
WATSONX_API_KEY=
WATSONX_PROJECT_ID=
WATSONX_URL=https://us-south.ml.cloud.ibm.com
WATSONX_MODEL_ID=ibm/granite-3-8b-instruct
```

The API key lives **only on the server**. It is never sent to the browser.

---

## Tests Passed

```
Test Files  24 passed (24)
     Tests 338 passed (338)
  Duration  ~4s
```

New test coverage:
- `geminiService.test.ts` — 14 tests
- `aiProvider.test.ts` — 7 tests
- All 19 pre-existing watsonxService tests still pass

---

## Build Result

```
client build: ✓ (vite, 2193 modules)
server build: ✓ (tsc, no errors)
typecheck:    ✓
```

---

## Security

- `GEMINI_API_KEY` is server-side only, never exposed to the browser
- `.gitignore` protects `.env` from being committed
- Error messages do not include API key values
- No secrets are logged

---

## Limitations

- `maxNewTokens` (from `ChatOptions`) is not forwarded to Gemini — Gemini manages
  output length automatically. This is documented in `geminiService.ts` but does not
  affect any current behavior since prompt length is controlled via the prompt library.
- The model name `gemini-2.0-flash` is the current safe default. Update `GEMINI_MODEL`
  in `.env` to use a different model.

---

## Mentor Verification

The AI Mentor must be verified manually once a `GEMINI_API_KEY` is added to `.env`:

1. Start: `npm run dev`
2. Open: `http://localhost:5173`
3. Click **Demo Repository** → **Analyze**
4. Open **AI Mentor**
5. Ask: _"How does authentication work in this repository?"_
6. Expect: a repository-grounded answer referencing actual file paths

The Mentor uses the same prompt library and repository digest as before.
All contexts (LEARN / CHECK / CONTRIBUTE) remain functional.
