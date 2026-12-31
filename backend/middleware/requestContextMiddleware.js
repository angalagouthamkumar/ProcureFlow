import crypto from 'node:crypto';
import { ApiError } from '../utils/apiResponse.js';
import { hasUnsafeMongoKeys } from '../utils/queryHelpers.js';

const SAFE_REQUEST_ID_REGEX = /^[a-zA-Z0-9._-]{8,64}$/;

/**
 * Attaches a validated correlation ID to each request and response.
 */
export function requestContextMiddleware(req, res, next) {
  const incomingId = req.headers['x-request-id'];
  const requestId =
    typeof incomingId === 'string' && SAFE_REQUEST_ID_REGEX.test(incomingId.trim())
      ? incomingId.trim()
      : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}

/**
 * Rejects requests containing MongoDB operator keys ("$" or ".") or prototype-pollution keys
 * in req.body, req.params, or req.query. Express 5 safe (never reassigns req.query).
 */
export function nosqlInjectionGuard(req, _res, next) {
  if (
    hasUnsafeMongoKeys(req.body) ||
    hasUnsafeMongoKeys(req.params) ||
    hasUnsafeMongoKeys(req.query)
  ) {
    return next(
      ApiError.badRequest(
        'Request contains invalid or disallowed field characters.',
        [],
        'INVALID_INPUT_KEYS'
      )
    );
  }
  return next();
}
