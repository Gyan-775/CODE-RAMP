import type { Request, Response, NextFunction } from "express";
import { ProviderError } from "../services/aiTypes.js";
import { GeminiError } from "../services/geminiService.js";
import { GitHubServiceError } from "../services/githubService.js";

export interface ApiError extends Error {
  statusCode?: number;
}

/**
 * Centralised error handler — must be registered after all routes.
 */
export function errorHandler(
  err: ApiError,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const providerKind = (err as { kind?: unknown }).kind;
  const isProviderError = err instanceof ProviderError ||
    err instanceof GeminiError ||
    (providerKind === "configuration" || providerKind === "authentication" ||
      providerKind === "authorization" || providerKind === "invalid_request" ||
      providerKind === "not_found" || providerKind === "rate_limit" ||
      providerKind === "timeout" || providerKind === "transient" ||
      providerKind === "invalid_response" || providerKind === "network");
  const kind = typeof providerKind === "string" ? providerKind : undefined;
  const status = isProviderError
    ? (err instanceof GeminiError
      ? err.statusCode ?? 503
      : kind === "configuration" ? 503
      : kind === "authentication" || kind === "authorization" || kind === "not_found" ? 502
      : kind === "timeout" ? 504
      : kind === "invalid_request" ? 400
      : 503)
    : err instanceof GitHubServiceError
      ? (err.kind === "not_found" ? 404
        : err.kind === "authentication" || err.kind === "authorization" ? 502
        : err.kind === "timeout" ? 504
        : err.statusCode === 403 ? 503
        : err.statusCode === 429 ? 429
        : err.statusCode ?? 502)
      : err.statusCode ?? 500;
  if (status >= 500) {
    console.error(JSON.stringify({
      event: "request_error",
      requestId: res.locals.requestId,
      method: req.method,
      path: req.path,
      errorType: err.name,
      providerKind,
      status,
    }));
  }
  const message = status >= 500
    ? isProviderError || err instanceof GitHubServiceError
      ? err.message
      : "Internal server error. Please try again later."
    : err.message ?? "Request failed";

  res.status(status).json({ data: null, error: message });
}

/** Wrap an async route handler so errors propagate to the error handler. */
export function asyncRoute(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) =>
    fn(req, res, next).catch(next);
}
