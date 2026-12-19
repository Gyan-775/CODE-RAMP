import cors from "cors";

const REQUIRED_ORIGINS = [
  "https://code-ramp-client.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

export function createCorsMiddleware() {
  const configuredOrigins = (process.env["CORS_ORIGIN"] ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (configuredOrigins.includes("*")) {
    console.warn("[cors] Ignoring wildcard CORS_ORIGIN; configure explicit origins instead.");
  }

  const allowedOrigins = new Set([...REQUIRED_ORIGINS, ...configuredOrigins.filter((origin) => origin !== "*")]);

  return cors({
    origin: (origin, callback) => callback(null, !origin || allowedOrigins.has(origin)),
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: false,
    preflightContinue: false,
    optionsSuccessStatus: 204,
  });
}
