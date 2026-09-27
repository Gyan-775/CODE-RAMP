# CodeRamp — Final Implementation Plan

> **Tagline:** "Learn the codebase. Prove you understand it. Ship safely."
> **IBM Bob 2.0 Hackathon Submission**
> **Development environment:** IBM Bob IDE (Plan mode → Agent mode → subagents → testing)

---

## 1. Executive Summary

CodeRamp is a web application that transforms an unfamiliar public GitHub repository into a
structured, adaptive developer onboarding experience. Unlike static documentation generators or
generic AI chatbots, CodeRamp implements an **Adaptive Codebase Learning Loop**: it assesses what
the developer understands, detects misconceptions and gaps, teaches through real repository
evidence, challenges the developer with targeted questions, re-assesses, and finally guides them
toward a realistic first contribution with a security-aware Readiness Report.

The product's three differentiating pillars are:
1. **Adaptive Codebase Learning Loop** — personalized to the individual developer's demonstrated knowledge.
2. **Vibe-Coder Safety Guard** — lightweight Security Preflight and Pre-Contribution Security Check.
3. **AI Codebase Mentor** — a repository-grounded conversational mentor with text, file evidence, and Mermaid visual explanations.

The application is built entirely with IBM watsonx.ai as the AI engine (official documented Chat
API only). IBM Bob IDE is the core development environment used throughout.

---

## 2. Complete Product Workflow

```
STEP 1 — REPOSITORY INPUT
  └─ User provides a public GitHub URL or selects the bundled sample repo

STEP 2 — REPOSITORY ANALYSIS
  └─ Fetch metadata, file tree, README, config files
  └─ Classify files (entry points, config, tests, docs, source)
  └─ Build a condensed repo digest

STEP 3 — SECURITY PREFLIGHT (Vibe-Coder Safety Guard)
  └─ Scan for exposed secrets, unsafe patterns, dependency concerns
  └─ Produce categorized findings with file evidence

STEP 4 — ONBOARDING CONTEXT CREATION
  └─ Generate: overview, architecture, important files, setup guidance
  └─ Store all results in SQLite under an onboarding session

STEP 5 — ANALYSIS DASHBOARD
  └─ Developer reviews: stack, architecture diagram, important files, setup, security findings

STEP 6 — AI CODEBASE MENTOR (LEARN state)
  └─ Developer asks free-form questions
  └─ Mentor answers with file/symbol evidence
  └─ Mentor generates Mermaid diagrams for architecture and request flows

STEP 7 — KNOWLEDGE CHECK (CHECK state)
  └─ Mentor generates repository-specific questions per concept
  └─ Developer answers
  └─ System scores answers, updates knowledge-concept states
  └─ Gaps and misconceptions are recorded

STEP 8 — GAP TEACHING LOOP
  └─ Mentor detects weak concepts
  └─ Explains with repository evidence
  └─ Presents a small challenge
  └─ Re-tests the developer
  └─ Updates concept state

STEP 9 — FIRST CONTRIBUTION GENERATION (CONTRIBUTE state)
  └─ System determines readiness
  └─ Generates repository-specific first task
  └─ Identifies relevant files, patterns, and tests

STEP 10 — SECURE CONTRIBUTION CHECK
  └─ Lightweight check on proposed contribution area
  └─ Security considerations included in task

STEP 11 — READINESS REPORT
  └─ Baseline vs current indicators
  └─ Knowledge-gap summary
  └─ Security findings
  └─ Contribution task + files + tests
  └─ Final state: LEARNING / NEEDS PRACTICE / CONTRIBUTION READY
```

---

## 3. System Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Browser (React + Vite)                │
│  HomePage | Dashboard | Mentor | KnowledgeMap |          │
│  Security | Roadmap | Contribution | ReadinessReport     │
└───────────────────────┬─────────────────────────────────┘
                        │ HTTP/JSON REST
┌───────────────────────▼─────────────────────────────────┐
│              Express API Server (Node.js/TS)             │
│  routes/: repo | mentor | learning | security |          │
│           contribution | readiness                       │
└──┬──────────────┬──────────────┬───────────┬────────────┘
   │              │              │           │
   ▼              ▼              ▼           ▼
GitHub         Analyzer       Mentor/    Security
Service        Service        Watsonx    Service
(fetch)        (classify)     Service    (scan)
   │              │              │           │
   └──────────────┴──────────────┴───────────┘
                        │
              ┌─────────▼──────────┐
              │   SQLite Database  │
              │   (better-sqlite3) │
              └────────────────────┘
                        │
              ┌─────────▼──────────┐
              │  IBM watsonx.ai    │
              │  Chat API          │
              │  IAM Token refresh │
              └────────────────────┘
```

### Key architectural decisions

| Decision | Rationale |
|---|---|
| Single Express server serves both API and static React build | Simple local demo; no reverse proxy needed |
| Async parallel analysis with Promise.all | GitHub fetches and file classification run concurrently |
| No polling; long-running analysis uses async response | Analysis completes in-request; response returns when done |
| SQLite synchronous API (better-sqlite3) | No async complexity; sufficient for single-process demo |
| Mermaid rendered client-side | Zero server dependency for diagrams; string output from AI |
| watsonx.ai Chat API only | Uses the current documented IBM watsonx.ai Chat API endpoint |

---

## 4. Folder Structure

```
coderamp/
├── client/                          # React + Vite + TypeScript frontend
│   ├── src/
│   │   ├── api/
│   │   │   └── client.ts            # typed fetch wrappers for all API routes
│   │   ├── components/
│   │   │   ├── RepoInput.tsx
│   │   │   ├── SectionCard.tsx
│   │   │   ├── MermaidDiagram.tsx   # renders Mermaid strings from AI
│   │   │   ├── KnowledgeMap.tsx     # concept grid with status indicators
│   │   │   ├── ChatMessage.tsx      # single mentor message with evidence
│   │   │   ├── ChatInterface.tsx    # full mentor chat panel
│   │   │   ├── ProgressBar.tsx
│   │   │   ├── FileList.tsx         # annotated file list with reasons
│   │   │   ├── SecurityFinding.tsx  # single security finding card
│   │   │   └── ReadinessGauge.tsx   # baseline vs current visual
│   │   ├── pages/
│   │   │   ├── HomePage.tsx
│   │   │   ├── DashboardPage.tsx
│   │   │   ├── MentorPage.tsx
│   │   │   ├── SecurityPage.tsx
│   │   │   ├── RoadmapPage.tsx
│   │   │   ├── ContributionPage.tsx
│   │   │   └── ReadinessPage.tsx
│   │   ├── hooks/
│   │   │   ├── useSession.ts        # localStorage session management
│   │   │   ├── useMentor.ts         # mentor state + message history
│   │   │   └── useKnowledge.ts      # concept-level knowledge state
│   │   ├── types/
│   │   │   └── index.ts             # shared TypeScript interfaces
│   │   ├── App.tsx
│   │   └── main.tsx
│   ├── index.html
│   ├── vite.config.ts
│   └── tailwind.config.ts
├── server/                          # Express + TypeScript backend
│   ├── routes/
│   │   ├── repo.ts
│   │   ├── mentor.ts
│   │   ├── learning.ts
│   │   ├── security.ts
│   │   ├── contribution.ts
│   │   └── readiness.ts
│   ├── services/
│   │   ├── githubService.ts         # GitHub REST API v3 calls
│   │   ├── analyzerService.ts       # file classification + repo digest
│   │   ├── watsonxService.ts        # IAM token + Chat API wrapper
│   │   ├── mentorService.ts         # mentor state machine + prompt routing
│   │   ├── securityService.ts       # Security Preflight + Pre-Contribution Security Check
│   │   ├── knowledgeService.ts      # concept tracking + gap detection
│   │   ├── contributionService.ts   # first-task generation
│   │   ├── readinessService.ts      # report assembly + scoring
│   │   └── promptLibrary.ts        # all structured prompt templates
│   ├── db/
│   │   ├── schema.sql
│   │   └── database.ts              # better-sqlite3 setup + typed helpers
│   ├── fixtures/
│   │   └── sample-repo.json         # bundled demo repo snapshot with attribution
│   ├── middleware/
│   │   ├── errorHandler.ts
│   │   └── requestLogger.ts
│   └── index.ts                     # Express entry point
├── shared/
│   └── types.ts                     # types shared between client and server
├── tests/
│   ├── server/
│   │   ├── analyzerService.test.ts
│   │   ├── watsonxService.test.ts
│   │   ├── securityService.test.ts
│   │   ├── knowledgeService.test.ts
│   │   ├── readinessService.test.ts
│   │   ├── contributionService.test.ts
│   │   └── routes/
│   │       ├── repo.test.ts
│   │       └── mentor.test.ts
│   └── client/
│       ├── RepoInput.test.tsx
│       ├── KnowledgeMap.test.tsx
│       └── ChatMessage.test.tsx
├── docs/
│   ├── architecture.md
│   ├── api.md
│   ├── security-notes.md
│   ├── demo-script.md
│   └── bob-usage.md                 # IBM Bob task-session evidence
├── bob_sessions/                    # IBM Bob task-session evidence (screenshots)
│   ├── README.md                    # index: screenshot filename → Bob capability demonstrated
│   ├── phase-01-scaffold/           # screenshots from Phase 1 Bob sessions
│   ├── phase-02-db/
│   ├── phase-03-github-analyzer/
│   ├── phase-04-watsonx/
│   ├── phase-05-security/
│   ├── phase-06-knowledge/
│   ├── phase-07-routes/
│   ├── phase-08-frontend/
│   ├── phase-09-integration/
│   ├── phase-10-testing/
│   └── phase-11-docs/
├── .env.example
├── .gitignore
├── package.json                     # npm workspaces root
├── tsconfig.base.json
├── vitest.config.ts
└── README.md
```

---

## 5. Database Schema

### `repositories`
| column | type | notes |
|---|---|---|
| id | TEXT PK | UUID |
| github_url | TEXT UNIQUE | canonical `https://github.com/owner/repo` |
| owner | TEXT | parsed from URL |
| name | TEXT | parsed from URL |
| default_branch | TEXT | from GitHub API |
| description | TEXT | |
| language | TEXT | primary language |
| stars | INTEGER | |
| digest | TEXT | condensed repo context used in AI prompts |
| analyzed_at | INTEGER | Unix timestamp |
| is_demo | INTEGER | 1 if bundled fixture |

### `onboarding_sessions`
| column | type | notes |
|---|---|---|
| id | TEXT PK | UUID; stored in client localStorage |
| repository_id | TEXT FK | |
| created_at | INTEGER | |
| updated_at | INTEGER | |
| mentor_state | TEXT | LEARN / CHECK / CONTRIBUTE |
| overall_status | TEXT | LEARNING / NEEDS_PRACTICE / CONTRIBUTION_READY |

### `knowledge_concepts`
| column | type | notes |
|---|---|---|
| id | INTEGER PK AUTOINCREMENT | |
| session_id | TEXT FK | |
| concept_key | TEXT | repository_structure / architecture / routing / auth / business_logic / database / testing / configuration / deployment / security |
| baseline_score | INTEGER | 0–100; recorded after first check |
| current_score | INTEGER | 0–100; updated after each check |
| status | TEXT | unknown / learning / partial / understood / gap |
| last_assessed_at | INTEGER | |

### `assessment_questions`
| column | type | notes |
|---|---|---|
| id | INTEGER PK AUTOINCREMENT | |
| session_id | TEXT FK | |
| concept_key | TEXT | |
| question_text | TEXT | AI-generated; repository-specific |
| correct_answer_hint | TEXT | stored for evaluation |
| created_at | INTEGER | |

### `assessment_attempts`
| column | type | notes |
|---|---|---|
| id | INTEGER PK AUTOINCREMENT | |
| question_id | INTEGER FK | |
| session_id | TEXT FK | |
| developer_answer | TEXT | |
| is_correct | INTEGER | 0/1 |
| ai_feedback | TEXT | explanation from mentor |
| attempted_at | INTEGER | |

### `knowledge_gaps`
| column | type | notes |
|---|---|---|
| id | INTEGER PK AUTOINCREMENT | |
| session_id | TEXT FK | |
| concept_key | TEXT | |
| misconception | TEXT | description of the misunderstanding |
| teaching_given | TEXT | explanation provided |
| resolved | INTEGER | 0/1 |
| resolved_at | INTEGER | |

### `mentor_messages`
| column | type | notes |
|---|---|---|
| id | INTEGER PK AUTOINCREMENT | |
| session_id | TEXT FK | |
| role | TEXT | user / assistant / system |
| content | TEXT | full message content |
| mentor_state | TEXT | LEARN / CHECK / CONTRIBUTE at time of message |
| evidence | TEXT | JSON array of file references |
| diagram | TEXT | Mermaid string if present |
| created_at | INTEGER | |

### `security_findings`
| column | type | notes |
|---|---|---|
| id | INTEGER PK AUTOINCREMENT | |
| repository_id | TEXT FK | |
| session_id | TEXT FK | |
| finding_type | TEXT | exposed_secret / unsafe_input / unsafe_config / dependency_concern / insecure_pattern |
| severity | TEXT | high / medium / low / info |
| file_path | TEXT | |
| description | TEXT | |
| remediation | TEXT | |
| knowledge_check_question | TEXT | |
| developer_understood | INTEGER | 0/1/null |

### `contribution_tasks`
| column | type | notes |
|---|---|---|
| id | INTEGER PK AUTOINCREMENT | |
| session_id | TEXT FK | |
| title | TEXT | |
| description | TEXT | |
| difficulty | TEXT | beginner / intermediate |
| relevant_files | TEXT | JSON array |
| related_patterns | TEXT | JSON text |
| related_tests | TEXT | JSON array |
| verification_steps | TEXT | |
| security_considerations | TEXT | |
| blast_radius_justification | TEXT | |
| secure_check_result | TEXT | |
| created_at | INTEGER | |

### `readiness_reports`
| column | type | notes |
|---|---|---|
| id | INTEGER PK AUTOINCREMENT | |
| session_id | TEXT FK | unique |
| knowledge_summary | TEXT | JSON: concept key → score |
| gaps_resolved | TEXT | JSON array of concept keys |
| gaps_remaining | TEXT | JSON array of concept keys |
| security_summary | TEXT | JSON: counts per severity |
| final_state | TEXT | LEARNING / NEEDS_PRACTICE / CONTRIBUTION_READY |
| generated_at | INTEGER | |

---

## 6. REST API Design

All responses use the envelope: `{ "data": ..., "error": null }` or `{ "data": null, "error": "message" }`.

### Repository
| Method | Path | Description |
|---|---|---|
| POST | /api/repo/analyze | Ingest and analyze a GitHub URL or trigger demo mode |
| GET | /api/repo/:repoId | Get repository summary |
| GET | /api/repo/:repoId/architecture | Get architecture section (AI-generated) |
| GET | /api/repo/:repoId/important-files | Get classified important files |
| GET | /api/repo/:repoId/setup | Get setup guide |

### Session
| Method | Path | Description |
|---|---|---|
| POST | /api/session | Create a new onboarding session for a repository |
| GET | /api/session/:sessionId | Get session state and mentor mode |
| PATCH | /api/session/:sessionId/state | Update mentor state (LEARN/CHECK/CONTRIBUTE) |

### Mentor
| Method | Path | Description |
|---|---|---|
| POST | /api/mentor/:sessionId/message | Send a message; receive mentor reply with evidence/diagram |
| GET | /api/mentor/:sessionId/history | Retrieve message history |

### Learning
| Method | Path | Description |
|---|---|---|
| POST | /api/learning/:sessionId/check | Generate a knowledge-check question for a concept |
| POST | /api/learning/:sessionId/answer | Submit an answer; receive score + feedback |
| GET | /api/learning/:sessionId/gaps | Retrieve current knowledge-gap map |
| GET | /api/learning/:sessionId/progress | Retrieve all concept scores |

### Security
| Method | Path | Description |
|---|---|---|
| POST | /api/security/:repoId/preflight | Run Security Preflight scan |
| GET | /api/security/:repoId/findings | Retrieve security findings |
| POST | /api/security/:sessionId/check-answer | Submit security knowledge-check answer |
| POST | /api/security/:sessionId/contribution-check | Run Pre-Contribution Security Check |

### Contribution
| Method | Path | Description |
|---|---|---|
| POST | /api/contribution/:sessionId/generate | Generate first-contribution task |
| GET | /api/contribution/:sessionId/task | Retrieve generated task |

### Readiness
| Method | Path | Description |
|---|---|---|
| GET | /api/readiness/:sessionId/report | Retrieve or generate the Readiness Report |

---

## 7. watsonx.ai Integration Design

### Authentication
- Server-side only — credentials never reach the browser.
- `WATSONX_API_KEY` exchanged for an IAM bearer token via:
  `POST https://iam.cloud.ibm.com/identity/token`
  with body `grant_type=urn:ibm:params:oauth:grant-type:apikey&apikey=${APIKEY}`.
- Token cached in memory with its expiry timestamp.
- Refreshed automatically when within 60 seconds of expiry.

### Inference endpoint
`POST {WATSONX_URL}/ml/v1/text/chat?version=2024-05-31`

This is the current documented IBM watsonx.ai Chat API endpoint for foundation model inference.
The `version` query parameter must be included with every request.

Request body:
```json
{
  "model_id": "${WATSONX_MODEL_ID}",
  "project_id": "${WATSONX_PROJECT_ID}",
  "messages": [
    { "role": "system", "content": "..." },
    { "role": "user", "content": [{ "type": "text", "text": "..." }] }
  ],
  "parameters": {
    "max_new_tokens": 1024,
    "time_limit": 30000
  }
}
```

Response parsing: `response.choices[0].message.content` — JSON.parse attempted; on failure, retry once with a stricter schema-enforcing prompt; on second failure, return a structured error.

### Model configuration
- Default: `ibm/granite-3-8b-instruct` (multitenant, immediately available, documented in IBM watsonx.ai foundation model specs).
- Overridable via `WATSONX_MODEL_ID` environment variable — set this to use any other available model.
- No model ID is hard-coded in application code. The only default appears in `.env.example` as a documented starting suggestion.

### Token budget
- Repo digest target: ≤ 3,500 tokens (leaves room for system prompt + question in context window).
- `max_new_tokens` per call:
  - Architecture/overview sections: 1,024
  - Short questions/answers: 512
  - First contribution task: 1,024
  - Mentor conversational reply: 768

### Prompt discipline
- Every prompt ends with an explicit JSON schema instruction.
- System prompt always includes: "You are a codebase mentor. Answer only from the provided repository context. If you cannot determine a fact from the context, say so explicitly."
- Diagrams requested as Mermaid strings inside the JSON response object.

---

## 8. AI Mentor State Design

The mentor operates in three logical states stored in `onboarding_sessions.mentor_state`.

### LEARN state
- Accepts free-form developer questions.
- All answers grounded in repo digest + previously fetched file content.
- Response includes: `{ answer, evidence: [{ file, symbol, reason }], diagram?: mermaid_string }`.
- Mentor does not ask knowledge-check questions in this state unless prompted.
- Transitions to CHECK when developer signals readiness OR after 5 LEARN exchanges.

### CHECK state
- Mentor generates repository-specific questions for each tracked concept.
- One question at a time; next question selected by weakest concept score.
- On correct answer: increment concept score, acknowledge, move to next concept.
- On incorrect answer: record gap, provide targeted explanation with file evidence, give a small challenge, re-ask a variant question.
- Transitions to CONTRIBUTE when all concept scores ≥ threshold (configurable, default 70).

### CONTRIBUTE state
- Mentor determines readiness based on concept scores.
- Generates the first-contribution task.
- Surfaces relevant files, patterns, and tests.
- Triggers Pre-Contribution Security Check.
- Produces Readiness Report.

---

## 9. Adaptive Learning State Machine

```
INITIAL
  └─ concept_key × session_id → status: "unknown", score: null

AFTER FIRST QUESTION ANSWERED
  └─ status: "learning", baseline_score recorded (0–100)

CORRECT ANSWER
  └─ score += 20 (capped at 100)
  └─ status: "partial" if score < 70, "understood" if score >= 70

INCORRECT ANSWER
  └─ score -= 10 (floored at 0)
  └─ status: "gap"
  └─ gap record created
  └─ teaching triggered

AFTER TEACHING + RE-TEST
  └─ score recalculated from re-test
  └─ if score >= 70: gap.resolved = 1

FINAL ASSESSMENT
  └─ overall_score = average of all concept scores
  └─ CONTRIBUTION_READY requires ALL THREE:
       • every required concept (repository_structure, architecture, routing,
         authentication, business_logic, testing, security) score >= 70
       • overall_score >= 80
       • no unresolved critical gaps (gaps on required concepts that are still status "gap")
  └─ NEEDS_PRACTICE: overall_score >= 60 but one or more conditions above not met
  └─ LEARNING: overall_score < 60
```

### Tracked concept keys
`repository_structure`, `architecture`, `routing`, `authentication`, `business_logic`,
`database`, `testing`, `configuration`, `deployment`, `security`

### Score-to-display mapping
| Score range | Display label | Symbol |
|---|---|---|
| 80–100 | Understood | ✓ |
| 50–79 | Partial | △ |
| 0–49 | Gap | ✗ |
| null | Not yet assessed | — |

---

## 10. Knowledge-Gap Logic

### Gap detection
A gap is created when `assessment_attempts.is_correct = 0` for a question on a concept.
Multiple gaps can exist per concept per session; each records the specific misconception.

### Gap resolution
1. Mentor delivers targeted explanation with repository file evidence.
2. Mentor presents a small challenge (e.g. "Which file handles X in this repo?").
3. Developer answers; result updates the concept score.
4. If new score ≥ threshold: `knowledge_gaps.resolved = 1`.

### Gap prioritization for mentor
`knowledgeService.getWeakestConcepts(sessionId)` returns concepts sorted by `current_score ASC`.
The mentor always targets the weakest unresolved concept next in CHECK state.

### Misconception recording
The AI evaluates developer answers against the correct answer hint stored in `assessment_questions`.
The evaluation prompt returns: `{ is_correct: bool, misconception?: string, feedback: string }`.
`misconception` is stored in `knowledge_gaps.misconception` for display in the Knowledge Gap Map.

---

## 11. Security Preflight Design (Vibe-Coder Safety Guard)

### Approach
The Security Preflight runs server-side during repository analysis.
It is a lightweight, pattern-based scan combined with AI-powered explanation.
It does NOT perform deep static analysis or claim to be a security audit.

### Checks performed (in `securityService.ts`)

| Check | Method |
|---|---|
| Exposed secrets / credentials | Regex patterns on file content: API keys, tokens, passwords in code |
| Unsafe environment patterns | Detect `.env` files committed, `process.env` without validation |
| Dependency concerns | Parse `package.json` / `requirements.txt` / `pom.xml`; flag outdated or known-risky patterns |
| Unsafe user-input handling | Pattern match for unsanitized input usage (SQL string concat, eval, innerHTML) |
| Obvious insecure coding patterns | Hard-coded credentials, disabled SSL verify, world-readable config |

### Finding schema
```typescript
interface SecurityFinding {
  finding_type: string;   // exposed_secret | unsafe_input | unsafe_config | dependency_concern | insecure_pattern
  severity: 'high' | 'medium' | 'low' | 'info';
  file_path: string;
  description: string;    // what was found
  remediation: string;    // safer approach
  knowledge_check_question: string; // what the developer should understand
}
```

### AI role in security
For each high/medium finding, `mentorService` constructs a prompt asking watsonx.ai to:
- explain the risk in plain language for a new developer
- provide a concrete remediation example
- generate a short knowledge-check question

### Output disclaimer
All findings are labelled: "Potential risk detected by automated checks. This is not a security audit."
No claims of "secure", "100% safe", or "vulnerability-free" are ever presented.

---

## 12. Pre-Contribution Security Check

Triggered from `POST /api/security/:sessionId/contribution-check` before generating the final Readiness Report.

**Scope clarification:** This check evaluates the *proposed contribution area* as identified in the
generated first-contribution task — specifically the relevant files and task description. It does
not receive or review actual developer-written code because no diff/code submission mechanism
exists in the MVP. All findings are scoped to the existing repository state in those files plus
AI-assessed risk in the task description itself.

### Checks performed on the proposed contribution area
Using the first-contribution task's `relevant_files` list:

| Check | Method |
|---|---|
| Secret exposure in relevant files | Re-run secret regex on the identified relevant files |
| Unsafe input handling patterns | Pattern-match for unvalidated input usage in the relevant file content |
| Suspicious configuration files in scope | Flag if any relevant file is a security-sensitive config file |
| Task description risk assessment | AI prompt: "Does this task description suggest any security concern?" |
| Test coverage verification | Verify `related_tests` is non-empty in the contribution task |

### Result in Readiness Report
```
Pre-Contribution Security Check:
  - Scope: existing repository state of identified relevant files + task description.
  - No obvious issue detected by the current checks.
  - Relevant tests identified: [list].
  - Security consideration: [text].
```

Never uses wording such as "100% secure" or "guaranteed vulnerability-free".
Results are labelled: "Findings scoped to existing repository files. No developer-submitted code was reviewed."

---

## 13. First-Contribution Generation Logic

### Inputs
- Repository digest (structure, language, recent commits summary)
- Developer's current concept scores (from `knowledge_concepts`)
- Repository's important files list
- Existing test files identified during analysis

### AI prompt strategy (`contributionService.ts`)
The prompt instructs watsonx.ai to:
1. Identify a real, small-scope task implied by the repository structure.
2. Match the task difficulty to the developer's demonstrated knowledge level.
3. Never suggest generic tasks ("add a button", "create a page").
4. Return a structured JSON object.

### Output schema
```typescript
interface ContributionTask {
  title: string;
  description: string;
  why_suitable: string;         // connects to developer's demonstrated understanding
  expected_difficulty: string;  // beginner | intermediate
  relevant_files: string[];     // actual paths from the repo
  existing_patterns: string;    // conventions to follow from the repo
  related_tests: string[];      // test files to run after change
  verification_steps: string;   // how developer verifies their change is correct
  security_considerations: string;
  blast_radius_justification: string; // why this is a safe, small-scope change
}
```

---

## 14. Visual Explanation and Diagram Design

### Diagram types supported
| Type | Used for | Mermaid subtype |
|---|---|---|
| Architecture overview | System layers, tech stack | `graph TD` |
| Request/data flow | Lifecycle of an HTTP request | `sequenceDiagram` |
| Module relationships | Dependencies between source files | `graph LR` |
| Knowledge gap map | Concept grid with status | Custom HTML/CSS grid (not Mermaid) |
| Baseline vs current | Before/after score bars | Custom HTML/CSS bars |
| Security flow | How auth or data protection works | `graph TD` |

### How diagrams are generated
- The AI mentor prompt includes: "If a diagram would significantly aid understanding, include a `diagram` field in your JSON response with a valid Mermaid string."
- The React `MermaidDiagram.tsx` component renders Mermaid strings client-side using the `mermaid` npm package.
- All diagram nodes referencing files use the actual file paths from the repository.
- If a diagram is not relevant, the `diagram` field is omitted (not an empty string).

### Grounding rule
Diagrams must only name files, modules, and components that appear in the repository digest.
The AI system prompt explicitly states: "Only reference actual repository files in diagrams."

---

## 15. UI Screen Structure

### Screen 1 — Home / Repository Input
- Hero text: product name, tagline, core value proposition.
- Text input for a public GitHub URL with format validation.
- "Use sample repository" button (triggers demo mode).
- Brief explanation of what CodeRamp does (3-line description, not marketing copy).
- Attribution note for the bundled sample repository.

### Screen 2 — Analysis Dashboard
- Repository metadata card: name, language, stars, description.
- Technology stack detected.
- Architecture section card with Mermaid diagram.
- Important files list with roles and file paths.
- Setup guide card (numbered steps).
- Security Preflight summary card: counts by severity, link to Security page.
- Analysis progress indicator.

### Screen 3 — AI Codebase Mentor
- Chat interface with scrollable message history.
- State indicator: LEARN / CHECK / CONTRIBUTE (top banner).
- Each AI message may include:
  - text explanation
  - `FileEvidence` component: `{ file_path, symbol, reason }`
  - `MermaidDiagram` component
- User input box with send button.
- "Switch to Check mode" / "Switch to Learn mode" toggle.

### Screen 4 — Knowledge Gap Map
- Concept grid: 10 concepts, each showing symbol + score + label.
- Weak concepts highlighted.
- "Practice this concept" action per gap.
- Baseline vs current score bars.
- Disclaimer: "Application-generated onboarding indicators."

### Screen 5 — Security Preflight
- Findings list grouped by severity: HIGH / MEDIUM / LOW / INFO.
- Each finding card: file path, description, remediation, knowledge-check question.
- Developer can answer the knowledge-check question inline.
- Disclaimer: "Potential risks detected by automated checks. Not a security audit."

### Screen 6 — Learning Roadmap
- Personalized concept list in priority order (weakest first).
- Current score per concept.
- Next recommended action per concept.
- Progress bar: concepts understood out of total.

### Screen 7 — First Contribution
- Task title and description.
- Why it is suitable for this developer.
- Expected difficulty.
- Relevant files (clickable, linked to GitHub).
- Existing patterns to follow.
- Related tests to run.
- Verification steps.
- Security considerations.
- Pre-Contribution Security Check result.

### Screen 8 — Readiness Report
- Baseline vs current indicators per concept (score bars).
- Knowledge gaps: resolved (green) and remaining (red).
- Security findings summary.
- Security knowledge-check results.
- Contribution task summary.
- Files and tests.
- Pre-Contribution Security Check result.
- Final readiness state: LEARNING / NEEDS PRACTICE / CONTRIBUTION READY.
- Disclaimer: "Application-generated indicators. Not a formal assessment."

---

## 16. Testing Strategy

### Framework
Vitest (single runner for both client and server TypeScript).
React Testing Library for component tests.
`vi.mock` / `vi.fn` for HTTP mocking in server tests.

### Server tests (priority order)

| Test file | What it covers |
|---|---|
| `analyzerService.test.ts` | File classification, digest building, truncation |
| `securityService.test.ts` | Pattern matching for each finding type |
| `knowledgeService.test.ts` | Score transitions, gap creation, gap resolution |
| `readinessService.test.ts` | Final state calculation logic |
| `contributionService.test.ts` | Task schema validation |
| `watsonxService.test.ts` | IAM token fetch, cache, refresh; chat call; JSON parse |
| `routes/repo.test.ts` | POST /api/repo/analyze validation and response shape |
| `routes/mentor.test.ts` | POST /api/mentor/:id/message; state guard |

### Client tests (priority order)

| Test file | What it covers |
|---|---|
| `RepoInput.test.tsx` | Render, URL validation, submit callback |
| `KnowledgeMap.test.tsx` | Concept grid renders all 10 concepts; correct status symbols |
| `ChatMessage.test.tsx` | Renders evidence list; renders Mermaid placeholder |

### What is NOT tested (explicitly excluded)
- End-to-end browser automation tests (Playwright/Cypress) — time constraint.
- 100% line coverage — not a goal.
- watsonx.ai live API calls in CI — mocked throughout.

---

## 17. Bob-Specific Development Workflow

IBM Bob IDE is the core development environment for CodeRamp.

### Bob capabilities used and how

| Bob capability | Where used |
|---|---|
| **Plan mode** | This plan file; architecture decisions; API design; schema design |
| **Agent mode** | All implementation subtasks (scaffold, services, routes, UI, tests) |
| **Subagents** | Repository-analysis specialist (Phase 3); Security service specialist (Phase 5); Frontend specialist (Phase 6) |
| **Parallel tasks** | Server services and client scaffold can be developed in parallel via subagents |
| **Skills** | `create-plan` skill (this planning session); skills activated per subtask where relevant |
| **Testing/debugging** | Bob Agent runs Vitest, diagnoses failures, fixes issues iteratively |
| **Code review** | Bob reviews each completed phase before moving to the next |
| **AGENTS.md / /init** | Project context file maintained for cross-session continuity |

### Bob task-session evidence
Each implementation phase is a separate Bob Agent subtask created via `start_subtask`.
The plan file is updated after each subtask: status changes from `[ ] pending` to `[x] done`.

**Screenshots and evidence** are saved to `bob_sessions/` at the workspace root:
- One subfolder per phase: `bob_sessions/phase-01-scaffold/`, `bob_sessions/phase-02-db/`, etc.
- Each subfolder contains screenshots of Bob task sessions (plan views, agent completions, subagent results, test run outputs) taken during that phase.
- A `bob_sessions/README.md` index file lists each screenshot with a caption describing the Bob capability demonstrated.
- Phase 11 (Documentation) includes a step to consolidate and verify all screenshots are present.

### Bob is not CodeRamp
Bob is the development environment. CodeRamp is the product being built.
The submission demonstrates Bob usage through documented task sessions, plan files, subagent use, and iterative Agent-mode implementation — not by claiming CodeRamp is built on Bob's API.

---

## 18. 18-Hour Implementation Schedule

### Phase 1 — Project Scaffold and Tooling (P0)
**Status:** [x] done

**Intent:** Establish the monorepo, TypeScript configs, Vite + Express dev server, Tailwind, health
route, CI baseline, and Bob session evidence directory.

**Expected Outcomes:**
- `npm run dev` starts React dev server (port 5173) and Express (port 3001).
- `/api/health` returns `{ status: "ok" }`.
- TypeScript compiles without errors.
- Tailwind renders on a stub page.
- `bob_sessions/` directory exists with `README.md` and `phase-01-scaffold/` subfolder.

**Todo:**
1. Create root `package.json` with npm workspaces: `client`, `server`.
2. Scaffold `client/` via `npm create vite@latest` (React + TypeScript).
3. Configure Tailwind CSS in `client/`.
4. Create `server/` with TypeScript + Express + better-sqlite3 + cors + dotenv.
5. Add Vite proxy: `/api` → `http://localhost:3001`.
6. Add `/api/health` route.
7. Add `concurrently` root dev script.
8. Create `.env.example` with all required variables.
9. Create `tsconfig.base.json` and per-package tsconfig extensions.
10. Configure Vitest at root.
11. Initialize `AGENTS.md` with project context for Bob cross-session continuity.
12. Create `bob_sessions/README.md` and `bob_sessions/phase-01-scaffold/` placeholder.

**Relevant context:** Root `index.html` is currently blank; it will be removed once `client/index.html` owns the entry point.

---

### Phase 2 — Database Setup (P0)
**Status:** [x] done

**Intent:** Create the SQLite schema and a typed DB access layer.

**Expected Outcomes:**
- `bobonboard.db` is auto-created on first server start.
- All 10 tables exist with correct columns.
- DB helpers are fully typed and exported.

**Todo:**
1. Write `server/db/schema.sql` with all 10 tables (CREATE TABLE IF NOT EXISTS).
2. Write `server/db/database.ts`: open DB, run schema, export typed helpers.
3. Smoke test: `tests/server/database.test.ts` — insert + read a session row.

---

### Phase 3 — GitHub Service and Analyzer (P0)
**Status:** [x] done

**Intent:** Fetch real repository data and build a condensed repo digest for AI context.

**Expected Outcomes:**
- `githubService.fetchRepoData(owner, repo)` returns typed `RepoData`.
- `analyzerService.buildDigest(repoData)` returns a digest ≤ 3,500 tokens.
- Demo mode loads `sample-repo.json` and returns the same shape.
- Unit tests pass with mocked HTTP.

**Todo:**
1. Write `server/services/githubService.ts`: fetch metadata, tree, README, config files.
2. Write `server/fixtures/sample-repo.json` from a small public repo (see Section 19 for source attribution).
3. Write `server/services/analyzerService.ts`: classify files, select top 15, build digest.
4. Write `tests/server/analyzerService.test.ts`.

---

### Phase 4 — watsonx.ai Service and Prompt Library (P0)
**Status:** [x] done

**Intent:** IAM token exchange, Chat API wrapper, and all structured prompts.

**Expected Outcomes:**
- `watsonxService.chat(messages)` returns parsed JSON or throws a typed error.
- IAM token is cached and auto-refreshed.
- `promptLibrary.ts` exports one builder function per AI task: architecture, important files, setup, mentor reply, knowledge question, answer evaluation, contribution task, security explanation.
- Unit tests pass with mocked HTTP.

**Todo:**
1. Write `server/services/watsonxService.ts` with IAM token flow and chat call.
2. Write `server/services/promptLibrary.ts` — one function per prompt type, each enforcing JSON output.
3. Write `tests/server/watsonxService.test.ts`.
4. Write `tests/server/promptBuilder.test.ts` (verify schema keywords in each prompt).

---

### Phase 5 — Security Service (P0)
**Status:** [x] done

**Intent:** Implement Security Preflight scans and Pre-Contribution Security Check.

**Expected Outcomes:**
- `securityService.runPreflight(repoData)` returns typed `SecurityFinding[]`.
- Each finding type has at least one passing unit test.
- Pre-Contribution Security Check evaluates the contribution task's relevant files and task description; results are labelled with scope disclaimer.

**Todo:**
1. Write `server/services/securityService.ts` with all 5 check types.
2. Add AI-powered explanation generation for high/medium findings.
3. Implement `runPreContributionCheck(task, repoData)` — scoped to relevant files + task description.
4. Write `tests/server/securityService.test.ts`.

---

### Phase 6 — Knowledge and Learning Services (P0)
**Status:** [x] done

**Intent:** Implement the adaptive knowledge-concept tracking and gap-detection logic.

**Expected Outcomes:**
- `knowledgeService` creates, updates, and resolves concepts and gaps.
- `readinessService.calculateReadiness(sessionId)` returns the correct final state.
- State-transition unit tests pass.

**Todo:**
1. Write `server/services/knowledgeService.ts`.
2. Write `server/services/mentorService.ts` (state machine + prompt routing).
3. Write `server/services/contributionService.ts`.
4. Write `server/services/readinessService.ts`.
5. Write tests for each service.

---

### Phase 7 — Express API Routes (P0)
**Status:** [x] done

**Intent:** Wire all services into clean REST endpoints.

**Expected Outcomes:**
- All routes listed in Section 6 are implemented and return correct shapes.
- Input validation rejects malformed requests with 400 + error message.
- Error handler middleware catches and formats all thrown errors.

**Todo:**
1. Write all 6 route files.
2. Register routes in `server/index.ts`.
3. Add error handler and request logger middleware.
4. Write `tests/server/routes/repo.test.ts` and `mentor.test.ts`.

---

### Phase 8 — React Frontend (P1)
**Status:** [ ] pending

**Intent:** Build the complete 8-screen UI with all required components.

**Expected Outcomes:**
- All 8 screens render with correct data from the API.
- Mermaid diagrams render in the Mentor and Dashboard.
- Knowledge Gap Map shows all 10 concepts with correct status.
- Loading and error states are present on every data-dependent screen.
- Layout is responsive (mobile + desktop).

**Todo:**
1. Write `client/src/api/client.ts` — all typed fetch wrappers.
2. Write `useSession`, `useMentor`, `useKnowledge` hooks.
3. Build all components (RepoInput, SectionCard, MermaidDiagram, KnowledgeMap, ChatMessage, ChatInterface, ProgressBar, FileList, SecurityFinding, ReadinessGauge).
4. Build all 8 page components.
5. Configure React Router with routes for each page.
6. Write client unit tests.

---

### Phase 9 — Integration and Demo Polish (P1)
**Status:** [ ] pending

**Intent:** Verify the complete end-to-end demo flow with the bundled sample repository.

**Expected Outcomes:**
- `USE_DEMO=true npm run dev` runs the complete workflow without API keys.
- All 8 screens work with demo data.
- Demo fixture produces a realistic and coherent onboarding experience.

**Todo:**
1. Pre-generate AI responses for all sections of the demo repo and store as fixture JSON.
2. Add demo mode banner to the UI.
3. Verify demo end-to-end: repo input → analysis → mentor → check → gaps → contribution → report.

---

### Phase 10 — Testing Pass (P0)
**Status:** [ ] pending

**Intent:** Run all tests, fix failures, ensure the test suite is green.

**Todo:**
1. Run `npm test` from root.
2. Fix any failures.
3. Verify all priority tests from Section 16 are present and passing.

---

### Phase 11 — Documentation and Deliverables (P1)
**Status:** [ ] pending

**Intent:** Finalize all required documentation for the hackathon submission and consolidate
all Bob task-session evidence.

**Todo:**
1. Write `README.md` (setup, env vars, run, test, demo, attribution).
2. Write `docs/architecture.md`.
3. Write `docs/api.md`.
4. Write `docs/security-notes.md`.
5. Write `docs/demo-script.md` (mirrors Section 22 of this plan).
6. Write `docs/bob-usage.md` (Bob task-session evidence narrative — describes each Bob capability used and references the screenshot evidence).
7. Write `docs/data-sources.md` (attribution: synthetic demo repo declaration, GitHub public API usage).
8. Remove or repurpose the blank root `index.html`.
9. Verify all `bob_sessions/phase-*/` subfolders contain at least one screenshot.
10. Finalize `bob_sessions/README.md` index — one row per screenshot: filename, phase, Bob capability demonstrated.

---

## 19. Bundled Sample Repository

**Selected repository:** CodeRamp Demo Repository — a synthetic repository created specifically
for CodeRamp onboarding and security demonstrations. It is not sourced from any external project.

**Name:** `coderamp-demo-app` (synthetic, created as part of this project)

**Rationale:**
- Fully deterministic — AI outputs and knowledge-check questions are predictable because the
  repository content is fixed and designed for that purpose.
- Contains enough structure to demonstrate all CodeRamp features without depending on a third-party
  repository that could change.
- No licensing complications, no attribution requirements beyond internal documentation.
- Includes at least one intentionally detectable security pattern for the Security Preflight demo.

**Repository structure (synthetic, all data is fictional and non-sensitive):**
```
coderamp-demo-app/
├── README.md                        # project overview, setup steps
├── package.json                     # fictional Node.js app dependencies
├── src/
│   ├── index.ts                     # Express entry point
│   ├── routes/
│   │   ├── userRoutes.ts            # user CRUD routes
│   │   └── orderRoutes.ts           # order management routes
│   ├── controllers/
│   │   ├── userController.ts        # request handling
│   │   └── orderController.ts
│   ├── services/
│   │   ├── userService.ts           # business logic
│   │   └── orderService.ts
│   ├── middleware/
│   │   ├── authMiddleware.ts        # JWT check
│   │   └── validationMiddleware.ts
│   ├── models/
│   │   ├── userModel.ts             # SQLite schema helper
│   │   └── orderModel.ts
│   └── config/
│       └── database.ts              # DB connection
├── tests/
│   ├── user.test.ts
│   └── order.test.ts
└── .env.example
```

**Intentional security pattern for demo** (included by design):
- `src/config/database.ts` contains a hard-coded fallback credential string — a deliberate
  example of an insecure pattern that the Security Preflight is designed to flag.
- All credentials are fictional (e.g. `password: "dev-only-do-not-use"`).

**Fixture file:** `server/fixtures/sample-repo.json`
- Contains: synthetic metadata, file tree, README, package.json, selected file contents.
- Top-level JSON comment: `"_attribution": "Synthetic repository created for CodeRamp demo purposes. All data is fictional."`.
- No real credentials, no real personal data, no third-party source code.

---

## 20. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| watsonx.ai API key unavailable during demo | Blocks all AI features | Pre-generate all AI responses as demo fixtures; `USE_DEMO=true` mode bypasses all live AI calls |
| GitHub rate limiting (60 req/hr unauthenticated) | Blocks repo analysis | Optional `GITHUB_TOKEN` in env; fallback to demo mode |
| watsonx.ai model response not valid JSON | Breaks section generation | Retry once with tighter schema prompt; hard-coded fallback error card if second attempt fails |
| AI generates hallucinated file paths | Breaks evidence display | System prompt explicitly prohibits inventing file paths; evidence display validates paths against the fetched tree |
| SQLite concurrency under demo load | Data corruption | `better-sqlite3` is synchronous; safe for single-process demo; no concurrent writers expected |
| TypeScript compilation errors block demo | Stops demo entirely | TypeScript strict mode enforced in Phase 1; compilation check runs before each phase |
| Mermaid syntax errors from AI | Diagram fails to render | Wrap `mermaid.render()` in try/catch; show text fallback if diagram invalid |
| 18-hour overrun | Incomplete MVP | P2 features excluded entirely; P1 features deferred to Phase 9 only if Phase 8 is complete |

---

## 21. Explicitly Excluded Features

The following are explicitly OUT OF SCOPE for the MVP:

- Private GitHub repository support
- GitHub OAuth or GitHub App integration
- WebSocket real-time streaming of AI responses
- Docker containerization or deployment pipeline
- User authentication or multi-user account management
- Email notifications
- Collaborative/pair onboarding sessions
- Side-by-side code editor
- Automated PR/issue creation
- Gamification badges or achievement systems
- Internationalization (i18n)
- Advanced animations or transitions beyond Tailwind defaults
- Vulnerability CVE database integration
- Dependency scanning beyond pattern-based heuristics
- Mobile app (iOS/Android)
- Browser extension
- Integration with Jira, Linear, or other issue trackers

---

## 22. Final Demo Flow

The demo follows one coherent story from unfamiliar codebase to verified contribution readiness.

```
STEP 1  Open CodeRamp. Explain the problem: "New developers waste days on unfamiliar repos."

STEP 2  Enter the sample repo URL (or click "Use sample repository").

STEP 3  Run Security Preflight.
         → Show 1-2 findings with file evidence and remediation guidance.
         → Answer the security knowledge-check question.

STEP 4  Show the Analysis Dashboard.
         → Repository overview, stack, important files.
         → Architecture diagram (Mermaid) — nodes linked to actual files.

STEP 5  Open AI Codebase Mentor (LEARN state).
         → Ask: "How does a request flow from entry point to the database?"
         → Show text answer + file evidence + request-flow Mermaid diagram.

STEP 6  Switch to CHECK state.
         → Mentor asks a repository-specific question about routing.
         → Give a wrong answer deliberately.
         → Show the Knowledge Gap Map — routing gap detected.
         → Mentor explains with file evidence, gives a small challenge.
         → Answer correctly.
         → Show Knowledge Gap Map updated: gap resolved.

STEP 7  Show baseline vs current indicators.
         → Architecture: 40% → 85%.
         → Routing: 20% → 90%.
         → Label: "Application-generated onboarding indicators."

STEP 8  Switch to CONTRIBUTE state.
         → Mentor generates a repository-specific first-contribution task.
         → Show: task description, relevant files (with actual paths), related tests.

STEP 9  Run Pre-Contribution Security Check.
         → "Scope: existing repository files and task description. No developer-submitted code reviewed."
         → "No obvious issue detected by the current checks."
         → Show security consideration for the task.

STEP 10 Show the final Readiness Report.
         → Knowledge summary, gaps resolved, security summary.
         → Final state: CONTRIBUTION READY.

STEP 11 Closing line:
         "From unfamiliar codebase to verified contribution readiness."

         "This is CodeRamp — not a summarizer, not a chatbot, not a scanner.
          An adaptive codebase learning loop with a Vibe-Coder Safety Guard,
          built with IBM Bob IDE."
```

---

## 23. MVP Acceptance Criteria

The MVP is complete when all of the following are true:

- [ ] `npm run dev` starts the application locally without errors.
- [ ] The bundled demo repository can be analyzed without GitHub API access (`USE_DEMO=true`).
- [ ] All 8 UI screens render with correct data.
- [ ] The AI Codebase Mentor responds to questions with repository-grounded answers.
- [ ] A correct knowledge-check answer increases the relevant concept score.
- [ ] An incorrect answer creates a gap record, triggers teaching, and allows re-test.
- [ ] The Knowledge Gap Map shows all 10 concepts with correct status indicators.
- [ ] The Security Preflight produces at least 1 finding for the demo repository.
- [ ] A first-contribution task is generated with real file paths from the repository.
- [ ] The Pre-Contribution Security Check runs and produces a scoped result with disclaimer.
- [ ] The Readiness Report shows baseline vs current indicators and a final readiness state.
- [ ] `npm test` runs and all priority tests pass.
- [ ] `.env.example` is complete; no credentials are committed.
- [ ] `README.md` covers setup, run, test, demo, and attribution.
- [ ] `docs/bob-usage.md` documents IBM Bob task-session evidence.
- [ ] The demo can be delivered in under 5 minutes following `docs/demo-script.md`.
