import type { Request, Response, NextFunction } from "express";

export interface ApiError extends Error {
  statusCode?: number;
}

/**
 * Centralised error handler — must be registered after all routes.
 */
export function errorHandler(
  err: ApiError,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const status = err.statusCode ?? 500;
  const message =
    process.env["NODE_ENV"] === "production" && status === 500
      ? "Internal server error"
      : err.message ?? "Internal server error";

  res.status(status).json({ data: null, error: message });
}

/** Wrap an async route handler so errors propagate to the error handler. */
export function asyncRoute(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) =>
    fn(req, res, next).catch(next);
}
