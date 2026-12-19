# Deployment

Set `AI_PROVIDER=nvidia`, `NVIDIA_API_KEY`, `NVIDIA_BASE_URL`, and
`NVIDIA_MODEL` in the server secret store. Do not provide provider credentials to
the client build. Set `CORS_ORIGIN` to the exact frontend origin, keep
`USE_DEMO=false`, and use a writable protected path for `DB_PATH`.

Build with `npm run build` and run the server with `npm run start --workspace=server`.
Terminate TLS at a trusted reverse proxy, restrict network access to the API,
monitor `/api/health`, request latency, 429s, and provider failure rates. Rotate
credentials immediately after suspected exposure.
