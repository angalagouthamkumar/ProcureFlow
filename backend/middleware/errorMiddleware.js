import { MonetaryInputError } from '../utils/calculateTotals.js';
import mongoose from 'mongoose';
import { ApiError, sendError } from '../utils/apiResponse.js';

function formatMongooseValidationErrors(err) {
  return Object.values(err.errors || {}).map((item) => ({
    field: item.path || 'unknown',
    message: item.message || 'Invalid value',
  }));
}

function formatDuplicateKeyError(err) {
  const keyFields = Object.keys(err.keyPattern || err.keyValue || {});
  const fieldList = keyFields.length > 0 ? keyFields.join(', ') : 'resource';
  return {
    message: `A record with the same ${fieldList} already exists.`,
    errors: keyFields.map((field) => ({
      field,
      message: `${field} must be unique.`,
    })),
  };
}

export function notFoundHandler(req, _res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`, 'ROUTE_NOT_FOUND'));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  if (res.headersSent) {
    return;
  }

  const isProduction = process.env.NODE_ENV === 'production';

  if (err instanceof MonetaryInputError) {
    return sendError(res, { statusCode: 400, code: 'INVALID_AMOUNT', message: err.message });
  }

  if (err instanceof mongoose.Error.VersionError) {
    return sendError(res, { statusCode: 409, code: 'STALE_RECORD', message: 'Record changed. Refresh and retry.' });
  }

  // Operational ApiError
  if (err instanceof ApiError) {
    return sendError(res, {
      statusCode: err.statusCode,
      message: err.message,
      errors: err.errors,
      code: err.code,
    });
  }

  // Malformed JSON request body
  if (err instanceof SyntaxError && (err.status === 400 || err.statusCode === 400) && 'body' in err) {
    return sendError(res, {
      statusCode: 400,
      message: 'Malformed JSON in request body.',
      errors: [],
      code: 'INVALID_JSON',
    });
  }

  // Oversized request payload
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return sendError(res, {
      statusCode: 413,
      message: 'Request payload exceeds the maximum allowed size.',
      errors: [],
      code: 'PAYLOAD_TOO_LARGE',
    });
  }

  // Mongoose ValidationError
  if (err instanceof mongoose.Error.ValidationError) {
    return sendError(res, {
      statusCode: 400,
      message: 'Validation failed.',
      errors: formatMongooseValidationErrors(err),
      code: 'VALIDATION_ERROR',
    });
  }

  // Mongoose CastError (e.g., invalid ObjectId)
  if (err instanceof mongoose.Error.CastError) {
    return sendError(res, {
      statusCode: 400,
      message: `Invalid ${err.path || 'identifier'} format.`,
      errors: [{ field: err.path || 'id', message: `Invalid value for ${err.path || 'id'}.` }],
      code: 'INVALID_ID',
    });
  }

  // MongoDB duplicate key conflict
  if (err?.code === 11000) {
    const { message, errors } = formatDuplicateKeyError(err);
    return sendError(res, {
      statusCode: 409,
      message,
      errors,
      code: 'DUPLICATE_KEY',
    });
  }

  // MongoDB connectivity / selection errors
  if (
    err?.name === 'MongoNetworkError' ||
    err?.name === 'MongoServerSelectionError' ||
    err?.name === 'MongooseServerSelectionError'
  ) {
    return sendError(res, {
      statusCode: 503,
      message: 'Database service is temporarily unavailable.',
      errors: [],
      code: 'DATABASE_UNAVAILABLE',
    });
  }

  // JWT verification errors
  if (err?.name === 'TokenExpiredError') {
    return sendError(res, {
      statusCode: 401,
      message: 'Authentication token has expired.',
      errors: [],
      code: 'TOKEN_EXPIRED',
    });
  }

  if (err?.name === 'JsonWebTokenError' || err?.name === 'NotBeforeError') {
    return sendError(res, {
      statusCode: 401,
      message: 'Invalid authentication token.',
      errors: [],
      code: 'INVALID_TOKEN',
    });
  }

  // CORS origin rejected
  if (err?.message === 'CORS origin not allowed') {
    return sendError(res, {
      statusCode: 403,
      message: 'Origin is not permitted by CORS policy.',
      errors: [],
      code: 'CORS_FORBIDDEN',
    });
  }

  // Log unexpected internal errors without leaking sensitive details to clients
  if (process.env.NODE_ENV !== 'test') {
    console.error(
      `[error] requestId=${req?.requestId || 'n/a'} method=${req?.method} path=${req?.path} name=${err?.name || 'Error'}`
    );
    if (!isProduction && err?.stack) {
      console.error(err.stack);
    }
  }

  return sendError(res, {
    statusCode: 500,
    message: isProduction ? 'An unexpected internal error occurred.' : err?.message || 'Internal server error',
    errors: [],
    code: 'INTERNAL_ERROR',
  });
}
