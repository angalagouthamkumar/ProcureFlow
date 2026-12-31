import { validationResult } from 'express-validator';
import { ApiError } from '../utils/apiResponse.js';
import { findUnexpectedFields, isValidObjectId } from '../utils/queryHelpers.js';

/**
 * Evaluates express-validator rules and returns a consistent 400 error payload on failure.
 */
export function handleValidationErrors(req, _res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) {
    return next();
  }

  const errors = result.array({ onlyFirstError: false }).map((err) => ({
    field: err.path || err.param || 'body',
    message: err.msg || 'Invalid value',
  }));

  return next(ApiError.badRequest('Validation failed.', errors, 'VALIDATION_ERROR'));
}

/**
 * Validates that a route param is a valid 24-hex MongoDB ObjectId.
 */
export function validateObjectIdParam(paramName = 'id') {
  return function objectIdParamValidator(req, _res, next) {
    const value = req.params?.[paramName];
    if (!isValidObjectId(value)) {
      return next(
        ApiError.badRequest(
          `Invalid ${paramName} parameter.`,
          [{ field: paramName, message: `${paramName} must be a valid ObjectId.` }],
          'INVALID_ID'
        )
      );
    }
    return next();
  };
}

/**
 * Rejects request bodies containing unexpected fields (strict mass-assignment protection).
 */
export function rejectUnexpectedBodyFields(allowedFields = [], { optional = false } = {}) {
  return function unexpectedFieldsGuard(req, _res, next) {
    const hasPayload = req.headers['transfer-encoding'] || Number(req.headers['content-length']) > 0;
    if (optional && req.body === undefined && !hasPayload) {
      req.body = {};
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return next(ApiError.badRequest('Request body must be a JSON object.', [], 'INVALID_BODY'));
    }

    const unexpected = findUnexpectedFields(req.body, allowedFields);
    if (unexpected.length > 0) {
      return next(
        ApiError.badRequest(
          'Request body contains disallowed or unknown fields.',
          unexpected.map((field) => ({
            field,
            message: `Field "${field}" is not allowed on this endpoint.`,
          })),
          'UNEXPECTED_FIELDS'
        )
      );
    }
    return next();
  };
}
