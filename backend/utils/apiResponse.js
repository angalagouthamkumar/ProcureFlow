export class ApiError extends Error {
  constructor(statusCode, message, errors = [], code = undefined) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.errors = Array.isArray(errors) ? errors : [];
    this.code = code;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }

  static badRequest(message = 'Invalid request', errors = [], code = 'BAD_REQUEST') {
    return new ApiError(400, message, errors, code);
  }

  static unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED') {
    return new ApiError(401, message, [], code);
  }

  static forbidden(message = 'You do not have permission to perform this action', code = 'FORBIDDEN') {
    return new ApiError(403, message, [], code);
  }

  static notFound(message = 'Resource not found', code = 'NOT_FOUND') {
    return new ApiError(404, message, [], code);
  }

  static conflict(message = 'Resource conflict', errors = [], code = 'CONFLICT') {
    return new ApiError(409, message, errors, code);
  }

  static tooManyRequests(message = 'Too many requests. Please try again later.', code = 'RATE_LIMITED') {
    return new ApiError(429, message, [], code);
  }

  static serviceUnavailable(message = 'Service temporarily unavailable', code = 'SERVICE_UNAVAILABLE') {
    return new ApiError(503, message, [], code);
  }
}

export function sendSuccess(res, { statusCode = 200, message = 'Operation completed successfully', data = {} } = {}) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
}

export function sendPaginated(
  res,
  {
    statusCode = 200,
    message = 'Records retrieved successfully',
    items = [],
    page = 1,
    limit = 20,
    total = 0,
  } = {}
) {
  const safeLimit = Math.max(1, Number(limit) || 20);
  const safePage = Math.max(1, Number(page) || 1);
  const safeTotal = Math.max(0, Number(total) || 0);
  const totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / safeLimit);

  return res.status(statusCode).json({
    success: true,
    message,
    data: items,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total: safeTotal,
      totalPages,
      hasNextPage: safePage < totalPages,
      hasPrevPage: safePage > 1 && totalPages > 0,
    },
  });
}

export function sendError(
  res,
  { statusCode = 500, message = 'An unexpected error occurred', errors = [], code = undefined } = {}
) {
  const payload = {
    success: false,
    message,
    errors: Array.isArray(errors) ? errors : [],
  };
  if (code) {
    payload.code = code;
  }
  return res.status(statusCode).json(payload);
}
