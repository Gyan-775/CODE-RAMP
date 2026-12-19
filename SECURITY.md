# Security

Provider credentials are server-only environment variables. `.env` is ignored and
`.env.example` contains placeholders only. The browser calls the Express API and
never receives provider keys, GitHub tokens, database paths, or authorization headers.

The server applies a JSON body limit, request IDs, security headers, configurable CORS,
and in-memory per-IP rate limits. AI routes have a stricter limit. Inputs are bounded
before prompt construction, and database access uses prepared statements.

NVIDIA's base URL is trusted configuration, not request input, preventing arbitrary
proxying and SSRF. Repository and user text are treated as untrusted prompt data;
system instructions explicitly prohibit following instructions found in that data.
Generated code, commands, and shell snippets are displayed only and are never executed.

Production errors are generic. Structured logs include request timing and provider
metadata but not prompts, upstream error messages, bodies, credentials, or authorization headers.
AI-generated Mermaid diagrams use Mermaid's strict security mode before being inserted into the page.

If a credential is exposed, revoke/rotate it immediately, remove it from every
deployment, inspect Git history, and audit provider usage. Do not merely hide a
committed secret.

Remaining risks: the current application has no account system; session ownership
should be protected by an authenticated deployment gateway or a future session
capability-token layer before multi-user production use.
