# Architecture

React/Vite in `client/` calls one Express server in `server/`. The server fetches
public GitHub metadata, builds a bounded repository digest, persists onboarding state
in SQLite, and serves typed JSON envelopes.

AI calls flow through `services/aiProvider.ts`, which selects NVIDIA NIM, Gemini, or
watsonx from `AI_PROVIDER`. Business services depend on the provider-neutral chat
contract. NVIDIA is the default and Gemini can be configured as a transient-error
fallback.

Architecture and setup responses use an in-memory TTL cache with stable SHA-256 keys
and in-flight request deduplication. User-specific mentor conversations are not
globally cached. Demo mode bypasses live AI and uses deterministic fixture services.

The browser is an untrusted client. Provider calls, secrets, database access, prompt
construction, validation, and error normalization remain on the backend.
