import { sendError } from '../utils/apiResponse.js';

const MAX_BUCKETS_PER_LIMITER = 50000;

/**
 * Bounded in-memory fixed-window rate limiter middleware.
 * Suitable for single-instance deployments; for multi-instance production clusters,
 * swap the backing store for Redis (documented in docs/ARCHITECTURE.md).
 */
export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  maxRequests = 100,
  message = 'Too many requests. Please try again later.',
  keyGenerator = (req) => req.ip || req.socket?.remoteAddress || 'unknown',
  skip = () => false,
} = {}) {
  const buckets = new Map();

  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.min(windowMs, 5 * 60 * 1000));

  if (typeof cleanupInterval.unref === 'function') {
    cleanupInterval.unref();
  }

  return function rateLimiter(req, res, next) {
    if (skip(req)) return next();

    const now = Date.now();
    const key = String(keyGenerator(req) || 'unknown');
    let entry = buckets.get(key);

    if (!entry || entry.resetAt <= now) {
      if (buckets.size >= MAX_BUCKETS_PER_LIMITER) {
        // Evict oldest insertion to keep memory strictly bounded
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) buckets.delete(oldestKey);
      }
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;

    const remaining = Math.max(0, maxRequests - entry.count);
    const resetSeconds = Math.ceil(entry.resetAt / 1000);

    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetSeconds));

    if (entry.count > maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return sendError(res, {
        statusCode: 429,
        message,
        errors: [],
        code: 'RATE_LIMITED',
      });
    }

    return next();
  };
}
