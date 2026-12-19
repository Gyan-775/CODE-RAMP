import type { NextFunction, Request, Response } from "express";
import { randomUUID } from "node:crypto";

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 60;
const AI_MAX_REQUESTS = 20;
const buckets = new Map<string, { count: number; resetAt: number }>();

export function requestId(req: Request, res: Response, next: NextFunction): void {
  const suppliedId = req.header("x-request-id");
  const id = suppliedId && /^[A-Za-z0-9._-]{1,80}$/.test(suppliedId)
    ? suppliedId
    : randomUUID();
  res.setHeader("x-request-id", id);
  res.locals.requestId = id;
  next();
}

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
}

export function rateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip ?? "unknown";
  const now = Date.now();
  const current = buckets.get(key);
  const limit = req.path.includes("/mentor") || req.path.includes("/learning") || req.path.includes("/contribution")
    ? AI_MAX_REQUESTS
    : MAX_REQUESTS;
  const bucket = !current || current.resetAt <= now
    ? { count: 0, resetAt: now + WINDOW_MS }
    : current;
  bucket.count += 1;
  buckets.set(key, bucket);
  if (bucket.count > limit) {
    res.setHeader("Retry-After", Math.ceil((bucket.resetAt - now) / 1000));
    res.status(429).json({ data: null, error: "Too many requests. Please try again later." });
    return;
  }
  next();
}

export function validateText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maxLength;
}

export function clearRateLimit(): void {
  buckets.clear();
}
