import type { Request, Response, NextFunction } from "express";

/**
 * Minimal request logger — prints method + path + status code.
 */
export function requestLogger(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const start = Date.now();
  res.on("finish", () => {
    const ms = Date.now() - start;
    const provider = process.env["AI_PROVIDER"] ?? (process.env["GEMINI_API_KEY"] ? "gemini" : "nvidia");
    console.log(JSON.stringify({
      event: "http_request",
      requestId: res.locals.requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: ms,
      provider: req.path.includes("/api/") ? provider : undefined,
    }));
  });
  next();
}
