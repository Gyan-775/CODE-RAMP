# Phase 6 — Knowledge and Learning Services
## Bob Task Session Evidence

**Date:** Phase 6 implementation session  
**Bob Mode:** Agent mode  
**Phase goal:** Implement CodeRamp's adaptive learning and AI mentor logic

---

## Services Implemented

### `server/services/knowledgeService.ts`
- Tracks 10 required concepts: `repository_structure`, `architecture`, `routing`, `authentication`, `business_logic`, `database`, `testing`, `configuration`, `deployment`, `security`
- 7 required concepts for `CONTRIBUTION_READY`: all except `database`, `configuration`, `deployment`
- Baseline / current score tracking with `upsertKnowledgeConcept`
- Gap creation on incorrect answer via `insertKnowledgeGap`
- Misconception recording: passed through from AI evaluation result
- Gap resolution via `recordTeachingForGap(gapId, teaching, newScore)` — resolves when `newScore >= 70`
- Weakest-concept selection: `getWeakestConcepts()` sorts by `current_score ASC`, nulls treated as 0
- `getNextConceptToCheck()` prioritises concepts with open gaps before low-score concepts
- `computeOverallScore()` averages all assessed concepts
- `hasUnresolvedCriticalGap()` checks open gaps on required concepts only

### `server/services/mentorService.ts`
- **LEARN state**: `handleLearnMessage()` calls watsonxService with `buildMentorReplyPrompt`, returns grounded answer + evidence + optional diagram; persists both user and assistant messages; suggests CHECK after 5 exchanges
- **CHECK state**: `generateCheckQuestion()` calls watsonxService with `buildKnowledgeQuestionPrompt` for weakest concept; returns congratulations when all above threshold
- **CHECK state**: `evaluateAnswer()` calls watsonxService with `buildAnswerEvaluationPrompt`; on incorrect: creates gap + records teaching; on correct: score increment
- State transitions: `transitionToCheck()`, `transitionToLearn()`, `checkContributeReadiness()`

### `server/services/contributionService.ts`
- `generateContributionTask()`: builds concept score map, calls `buildContributionTaskPrompt`, validates result, persists to DB
- `validateContributionTask()`: rejects missing title/description/relevant_files/blast_radius_justification/verification_steps; rejects generic phrases ("add a button", "create a page", etc.)
- `getTask()`: retrieves the last generated task for a session

### `server/services/readinessService.ts`
- `evaluateReadiness()`: pure function, checks all 3 CONTRIBUTION_READY conditions
  - All required concepts >= 70
  - Overall average >= 80
  - No unresolved critical gaps
- `NEEDS_PRACTICE`: overall >= 60 but conditions not all met; reason string identifies which condition failed
- `LEARNING`: overall < 60
- `generateAndSaveReadinessReport()`: evaluates, persists report, updates session `overall_status`

---

## TypeScript Fixes Applied

- `server/services/mentorService.ts` line 156: Fixed `exactOptionalPropertyTypes` error by conditionally setting `suggested_transition` property only when it is defined
- `server/services/demoService.ts` line 31: Fixed cast via `unknown` intermediate (`rest as unknown as RepoData`)

---

## Test Results

```
Test Files  10 passed (10)
      Tests  213 passed (213)
   Duration  899ms
```

### Phase 6 test coverage (new tests in this phase):

| Test file | Tests | What it covers |
|---|---|---|
| `knowledgeService.test.ts` | 39 | Score transitions, gap creation/resolution, weakest concept selection, concept initialization, boundary scores |
| `mentorService.test.ts` | 10 | LEARN state replies, message persistence, CHECK question generation, state transitions |
| `readinessService.test.ts` | 19 | LEARNING/NEEDS_PRACTICE/CONTRIBUTION_READY states, boundary conditions, report persistence, contribution task validation |

---

## Bob Capabilities Demonstrated

| Capability | How used |
|---|---|
| **Agent mode** | Inspected all existing service and test files; identified TypeScript errors; applied targeted fixes |
| **File investigation tools** | Used `read_file`, `list_files`, `FindSymbol` to understand pre-existing Phase 6 implementations before making changes |
| **TypeScript validation** | Ran `npm run typecheck --workspace=server` to identify and fix two TypeScript errors |
| **Test execution** | Ran full test suite; confirmed 213/213 passing after fixes |
| **Minimal change discipline** | Did not rewrite completed services; only fixed the two TypeScript compile errors found |
