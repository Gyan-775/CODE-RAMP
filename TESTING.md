# Testing

Run:

```sh
npm test
npm run typecheck
npm run build
npm audit --omit=dev
```

Provider tests cover missing credentials, success, malformed/oversized input,
authentication and authorization failures, transient retry, and cache behavior.
Keep live credentials out of tests; mock `fetch` and use `USE_DEMO=true` for
deterministic integration coverage.
