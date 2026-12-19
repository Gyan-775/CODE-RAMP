# Deployment

For separate Vercel and Render deployments, set `VITE_API_BASE_URL` in the
Vercel Production environment to the Render service origin, for example
`https://<render-service>.onrender.com` (origin only, with no `/api` suffix).
Vite embeds this value at build time, so redeploy after changing it. The client
uses the relative `/api` path and Vite's `localhost:3001` proxy when this value
is unset in local development.

The backend explicitly allows `https://code-ramp-client.vercel.app` and local
Vite origins (`http://localhost:5173`, `http://127.0.0.1:5173`). Set
`CORS_ORIGIN` in Render to any additional exact frontend origins you use;
multiple origins can be comma-separated. Never set it to `*`.
Set `AI_PROVIDER=nvidia`, `NVIDIA_API_KEY`, `NVIDIA_BASE_URL`, and
`NVIDIA_MODEL` in the server secret store. Do not provide provider credentials to
the client build. Keep `USE_DEMO=false` and use a writable protected path for
`DB_PATH`.

The Render service is API-only: `GET /` may return `Cannot GET /`; verify it at
`GET /api/health`. Repository analysis is `POST /api/repo/analyze`.

Build with `npm run build` and run the server with `npm run start --workspace=server`.
Terminate TLS at a trusted reverse proxy, restrict network access to the API,
monitor `/api/health`, request latency, 429s, and provider failure rates. Rotate
credentials immediately after suspected exposure.
