/**
 * server/services/demoMentorService.ts
 *
 * Deterministic demo Mentor for USE_DEMO=true mode.
 *
 * IMPORTANT: This service makes ZERO external API calls.
 * No Gemini. No GitHub. No network requests.
 *
 * Responses are grounded in the bundled demo repository fixture
 * (server/fixtures/sample-repo.json) — the coderamp-demo-app TypeScript REST API.
 *
 * Design:
 *   - Keyword/intent routing over a compact response map
 *   - Falls through to a generic "here's what I know" answer
 *   - Never fabricates file paths or architecture details
 *   - Supports LEARN, CHECK, CONTRIBUTE states
 */

// ─────────────────────────────────────────────────────────────────────────────
// Demo repository facts (grounded in sample-repo.json)
// ─────────────────────────────────────────────────────────────────────────────

const DEMO_REPO = "coderamp-demo-app";
const DEMO_OWNER = "coderamp-demo";

/** Key facts about the demo repository extracted from the fixture */
const DEMO_FACTS = {
  entryPoint: "src/index.ts",
  authFile: "src/middleware/authMiddleware.ts",
  userRoutes: "src/routes/userRoutes.ts",
  orderRoutes: "src/routes/orderRoutes.ts",
  userController: "src/controllers/userController.ts",
  orderController: "src/controllers/orderController.ts",
  userService: "src/services/userService.ts",
  orderService: "src/services/orderService.ts",
  userModel: "src/models/userModel.ts",
  orderModel: "src/models/orderModel.ts",
  dbConfig: "src/config/database.ts",
  validationMiddleware: "src/middleware/validationMiddleware.ts",
  userTests: "tests/user.test.ts",
  orderTests: "tests/order.test.ts",
};

// ─────────────────────────────────────────────────────────────────────────────
// Response type (matches MentorReply shape used by the route)
// ─────────────────────────────────────────────────────────────────────────────

export interface DemoMentorReply {
  role: "assistant";
  content: string;
  evidence: Array<{ file: string; symbol: string | null; reason: string }>;
  diagram: string | null;
  mentor_state: "LEARN" | "CHECK" | "CONTRIBUTE";
  suggested_transition?: "CHECK";
}

// ─────────────────────────────────────────────────────────────────────────────
// Intent → response map
// ─────────────────────────────────────────────────────────────────────────────

interface DemoResponse {
  content: string;
  evidence: Array<{ file: string; symbol: string | null; reason: string }>;
  diagram: string | null;
}

const RESPONSES: Array<{ keywords: string[]; response: DemoResponse }> = [
  {
    keywords: ["auth", "authentication", "jwt", "token", "login", "bearer", "protect"],
    response: {
      content:
        `Authentication in **${DEMO_REPO}** uses JWT (JSON Web Tokens).\n\n` +
        `All routes except \`POST /api/users\` (user registration) require an ` +
        "`Authorization: Bearer <token>` header.\n\n" +
        `The token is validated in \`${DEMO_FACTS.authFile}\`. ` +
        `This middleware extracts the token from the header, verifies it with the secret key, ` +
        `and attaches the decoded user to the request object before passing it to the next handler.\n\n` +
        `If the token is missing or invalid, the middleware returns a **401 Unauthorized** response.`,
      evidence: [
        { file: DEMO_FACTS.authFile, symbol: "authMiddleware", reason: "JWT token validation logic" },
        { file: DEMO_FACTS.userRoutes, symbol: null, reason: "Routes that require authentication" },
      ],
      diagram: null,
    },
  },
  {
    keywords: ["route", "routing", "router", "endpoint", "api", "request flow", "url"],
    response: {
      content:
        `**${DEMO_REPO}** has two route groups:\n\n` +
        `**Users** (\`${DEMO_FACTS.userRoutes}\`):\n` +
        `- \`GET /api/users\` — list all users\n` +
        `- \`POST /api/users\` — create a user (no auth required)\n` +
        `- \`GET /api/users/:id\` — get a user\n` +
        `- \`PUT /api/users/:id\` — update a user\n` +
        `- \`DELETE /api/users/:id\` — delete a user\n\n` +
        `**Orders** (\`${DEMO_FACTS.orderRoutes}\`):\n` +
        `- \`GET /api/orders\` — list all orders\n` +
        `- \`POST /api/orders\` — create an order\n` +
        `- \`GET /api/orders/:id\` — get an order\n\n` +
        `All order routes and most user routes require the JWT middleware.`,
      evidence: [
        { file: DEMO_FACTS.userRoutes, symbol: null, reason: "User API route definitions" },
        { file: DEMO_FACTS.orderRoutes, symbol: null, reason: "Order API route definitions" },
        { file: DEMO_FACTS.entryPoint, symbol: null, reason: "Express app entry point — routes are mounted here" },
      ],
      diagram:
        "graph LR\n" +
        "  A[HTTP Request] --> B[src/index.ts]\n" +
        "  B --> C[src/routes/userRoutes.ts]\n" +
        "  B --> D[src/routes/orderRoutes.ts]\n" +
        "  C --> E[src/controllers/userController.ts]\n" +
        "  D --> F[src/controllers/orderController.ts]",
    },
  },
  {
    keywords: ["start", "entry", "index", "main", "boot", "server", "app start"],
    response: {
      content:
        `The application starts in **\`${DEMO_FACTS.entryPoint}\`**.\n\n` +
        `This file:\n` +
        `1. Loads environment variables via \`dotenv\`\n` +
        `2. Creates the Express app instance\n` +
        `3. Registers global middleware (CORS, body-parsing, auth)\n` +
        `4. Mounts the route groups under \`/api/users\` and \`/api/orders\`\n` +
        `5. Starts listening on the configured \`PORT\`\n\n` +
        `Run it with \`npm run dev\` (using \`tsx\` for TypeScript execution).`,
      evidence: [
        { file: DEMO_FACTS.entryPoint, symbol: null, reason: "Application entry point — Express app is created and started here" },
      ],
      diagram: null,
    },
  },
  {
    keywords: ["architecture", "layer", "structure", "layout", "design", "pattern", "overview"],
    response: {
      content:
        `**${DEMO_REPO}** follows a classic layered architecture:\n\n` +
        `\`\`\`\nRequest\n  └─> Router (src/routes/)\n` +
        `        └─> Controller (src/controllers/)\n` +
        `              └─> Service (src/services/)\n` +
        `                    └─> Model (src/models/)\n` +
        `                          └─> Database (src/config/database.ts)\n\`\`\`\n\n` +
        `**Routes** handle HTTP wiring. **Controllers** parse requests and call services. ` +
        `**Services** contain business logic. **Models** wrap database queries. ` +
        `**Config** manages the SQLite connection.`,
      evidence: [
        { file: DEMO_FACTS.entryPoint, symbol: null, reason: "Top-level app + router mounting" },
        { file: DEMO_FACTS.userController, symbol: null, reason: "Example controller layer" },
        { file: DEMO_FACTS.userService, symbol: null, reason: "Example service/business-logic layer" },
        { file: DEMO_FACTS.userModel, symbol: null, reason: "Example model/data-access layer" },
        { file: DEMO_FACTS.dbConfig, symbol: "getDatabase", reason: "Database connection config" },
      ],
      diagram:
        "graph TD\n" +
        "  R[src/routes/] --> C[src/controllers/]\n" +
        "  C --> S[src/services/]\n" +
        "  S --> M[src/models/]\n" +
        "  M --> DB[(SQLite via src/config/database.ts)]",
    },
  },
  {
    keywords: ["important file", "key file", "what file", "where is", "file to read", "start reading"],
    response: {
      content:
        `The most important files to read first in **${DEMO_REPO}**:\n\n` +
        `1. **\`${DEMO_FACTS.entryPoint}\`** — application entry point\n` +
        `2. **\`${DEMO_FACTS.authFile}\`** — how authentication works\n` +
        `3. **\`${DEMO_FACTS.userRoutes}\`** — user API routes\n` +
        `4. **\`${DEMO_FACTS.userController}\`** — request handling for users\n` +
        `5. **\`${DEMO_FACTS.userService}\`** — user business logic\n` +
        `6. **\`${DEMO_FACTS.dbConfig}\`** — database setup\n` +
        `7. **\`${DEMO_FACTS.userTests}\`** — how the code is tested`,
      evidence: [
        { file: DEMO_FACTS.entryPoint, symbol: null, reason: "Entry point — best starting place" },
        { file: DEMO_FACTS.authFile, symbol: null, reason: "Authentication — cross-cutting concern" },
        { file: DEMO_FACTS.userService, symbol: null, reason: "Core business logic" },
      ],
      diagram: null,
    },
  },
  {
    keywords: ["business logic", "service", "logic layer", "domain", "use case"],
    response: {
      content:
        `Business logic lives in the **service layer** under \`src/services/\`:\n\n` +
        `- **\`${DEMO_FACTS.userService}\`** — user creation, lookup, updates, deletion\n` +
        `- **\`${DEMO_FACTS.orderService}\`** — order creation, status updates, retrieval\n\n` +
        `Services are called by controllers and call models for data access. ` +
        `They are the right place to add new business rules without touching HTTP routing.`,
      evidence: [
        { file: DEMO_FACTS.userService, symbol: null, reason: "User business logic" },
        { file: DEMO_FACTS.orderService, symbol: null, reason: "Order business logic" },
      ],
      diagram: null,
    },
  },
  {
    keywords: ["test", "testing", "spec", "coverage", "vitest", "jest", "unit"],
    response: {
      content:
        `**${DEMO_REPO}** uses **Vitest** for testing. Tests live in the \`tests/\` directory:\n\n` +
        `- **\`${DEMO_FACTS.userTests}\`** — tests for user service and controller logic\n` +
        `- **\`${DEMO_FACTS.orderTests}\`** — tests for order service and controller logic\n\n` +
        `Run the test suite with:\n\`\`\`bash\nnpm test\n\`\`\`\n\n` +
        `Tests focus on service-layer behavior and are a good guide to how the codebase is expected to work.`,
      evidence: [
        { file: DEMO_FACTS.userTests, symbol: null, reason: "User service/controller tests" },
        { file: DEMO_FACTS.orderTests, symbol: null, reason: "Order service/controller tests" },
      ],
      diagram: null,
    },
  },
  {
    keywords: ["security", "vulnerability", "issue", "credential", "password", "hardcoded", "risk", "finding"],
    response: {
      content:
        `The Security Preflight found a potential issue in **${DEMO_REPO}**:\n\n` +
        `**File:** \`${DEMO_FACTS.dbConfig}\`\n\n` +
        `**Issue:** A hard-coded fallback credential:\n` +
        `\`const DB_PASSWORD = process.env.DB_PASSWORD ?? 'dev-only-do-not-use';\`\n\n` +
        `**Risk:** If the environment variable is not set in production, the literal string becomes the password. ` +
        `Hard-coded credentials can be discovered through code review or version history.\n\n` +
        `**Safer approach:** Require the environment variable explicitly — throw an error at startup if it's missing, ` +
        `rather than falling back to a hardcoded value.`,
      evidence: [
        { file: DEMO_FACTS.dbConfig, symbol: "DB_PASSWORD", reason: "Hard-coded fallback credential — intentional security demo" },
      ],
      diagram: null,
    },
  },
  {
    keywords: ["setup", "install", "run", "start local", "get started", "how to run", "getting started"],
    response: {
      content:
        `To set up **${DEMO_REPO}** locally:\n\n` +
        `1. \`npm install\` — install dependencies\n` +
        `2. \`cp .env.example .env\` — create your local config\n` +
        `3. Edit \`.env\` and fill in \`DB_PASSWORD\` and other required variables\n` +
        `4. \`npm run dev\` — start the development server with hot reload\n\n` +
        `The app uses **SQLite** via \`better-sqlite3\`, so no separate database server is needed.`,
      evidence: [
        { file: "README.md", symbol: null, reason: "Setup instructions" },
        { file: DEMO_FACTS.dbConfig, symbol: null, reason: "Database configuration" },
      ],
      diagram: null,
    },
  },
  {
    keywords: ["contribute", "contribution", "first task", "first pr", "what should i work on", "where to start"],
    response: {
      content:
        `Based on your demonstrated knowledge of **${DEMO_REPO}**, a good first contribution would be:\n\n` +
        `**Add input validation to the user creation endpoint**\n\n` +
        `- File: \`${DEMO_FACTS.userController}\`\n` +
        `- The \`POST /api/users\` handler currently accepts any request body. ` +
        `Add **Zod schema validation** (the library is already in \`package.json\`) to validate ` +
        `that \`name\`, \`email\`, and \`password\` are present and valid.\n` +
        `- Follow the pattern in \`${DEMO_FACTS.validationMiddleware}\`\n` +
        `- Add a test case in \`${DEMO_FACTS.userTests}\`\n\n` +
        `This is a small, well-scoped change that touches one controller function and one test file.`,
      evidence: [
        { file: DEMO_FACTS.userController, symbol: "createUser", reason: "Target function for input validation" },
        { file: DEMO_FACTS.validationMiddleware, symbol: null, reason: "Existing validation pattern to follow" },
        { file: DEMO_FACTS.userTests, symbol: null, reason: "Add test case here" },
      ],
      diagram: null,
    },
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Default fallback response
// ─────────────────────────────────────────────────────────────────────────────

const DEFAULT_RESPONSE: DemoResponse = {
  content:
    `I can answer questions about **${DEMO_OWNER}/${DEMO_REPO}**, a fictional TypeScript REST API ` +
    `used to demonstrate CodeRamp onboarding.\n\n` +
    `Key topics I can help with:\n` +
    `- Authentication (JWT middleware)\n` +
    `- Routing (users + orders API)\n` +
    `- Application structure and layered architecture\n` +
    `- Important files to read first\n` +
    `- Business logic in the service layer\n` +
    `- Testing with Vitest\n` +
    `- The security finding in \`src/config/database.ts\`\n` +
    `- How to set up and run the project\n` +
    `- First contribution suggestions\n\n` +
    `Try asking: *"How does authentication work?"* or *"Show me the request flow."*`,
  evidence: [
    { file: DEMO_FACTS.entryPoint, symbol: null, reason: "Application entry point" },
  ],
  diagram: null,
};

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Handle a LEARN-mode message in demo mode.
 * Returns a deterministic, repository-grounded reply with no external API call.
 */
export function handleDemoLearnMessage(
  question: string,
  exchangeCount: number,
): DemoMentorReply {
  const lower = question.toLowerCase();

  let matched: DemoResponse | null = null;
  for (const entry of RESPONSES) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      matched = entry.response;
      break;
    }
  }

  const { content, evidence, diagram } = matched ?? DEFAULT_RESPONSE;

  const reply: DemoMentorReply = {
    role: "assistant",
    content,
    evidence,
    diagram,
    mentor_state: "LEARN",
  };

  // Suggest CHECK after LEARN_EXCHANGE_LIMIT exchanges
  if (exchangeCount >= 5) {
    reply.suggested_transition = "CHECK";
  }

  return reply;
}

/**
 * Generate a deterministic knowledge-check question in demo mode.
 */
export function getDemoCheckQuestion(conceptKey: string): {
  question: string;
  concept_key: string;
  correct_answer_hint: string;
} {
  const questions: Record<string, { question: string; correct_answer_hint: string }> = {
    authentication: {
      question: `In ${DEMO_REPO}, which file handles JWT token validation, and what HTTP header must clients send?`,
      correct_answer_hint: `${DEMO_FACTS.authFile} validates JWTs; clients send Authorization: Bearer <token>`,
    },
    routing: {
      question: `In ${DEMO_REPO}, which file defines the user API routes, and how many HTTP methods are used for /api/users?`,
      correct_answer_hint: `${DEMO_FACTS.userRoutes} defines user routes; GET, POST, PUT, DELETE are used`,
    },
    repository_structure: {
      question: `Describe the folder structure of ${DEMO_REPO}. What does each top-level src/ subfolder contain?`,
      correct_answer_hint: `routes/ (HTTP routing), controllers/ (request handling), services/ (business logic), models/ (data access), middleware/ (auth/validation), config/ (database)`,
    },
    architecture: {
      question: `What architectural pattern does ${DEMO_REPO} follow, and in what order are the layers called for a typical API request?`,
      correct_answer_hint: `Layered architecture: Router → Controller → Service → Model → Database`,
    },
    testing: {
      question: `Where do tests live in ${DEMO_REPO}, and which testing library is used?`,
      correct_answer_hint: `Tests are in tests/ directory; Vitest is used (tests/user.test.ts, tests/order.test.ts)`,
    },
    security: {
      question: `What security issue exists in ${DEMO_FACTS.dbConfig} and why is it a risk?`,
      correct_answer_hint: `Hard-coded fallback credential DB_PASSWORD = 'dev-only-do-not-use' — if env var is missing, the literal string becomes the password`,
    },
    business_logic: {
      question: `In ${DEMO_REPO}, where does user business logic live, and what is the responsibility of that layer?`,
      correct_answer_hint: `${DEMO_FACTS.userService} — the service layer handles business rules and is called by controllers`,
    },
  };

  const q = questions[conceptKey] ?? {
    question: `Describe the role of the \`${conceptKey}\` concept in ${DEMO_REPO}.`,
    correct_answer_hint: `The answer should reference actual files from the repository tree.`,
  };

  return { question: q.question, concept_key: conceptKey, correct_answer_hint: q.correct_answer_hint };
}
