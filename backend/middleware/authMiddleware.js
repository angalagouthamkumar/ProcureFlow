import User from '../models/User.js';
import { ApiError } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyToken } from '../utils/generateToken.js';
import { USER_STATUS } from '../utils/constants.js';
import { isValidObjectId } from '../utils/queryHelpers.js';

function extractBearerToken(authHeader) {
  if (typeof authHeader !== 'string') return null;
  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
  const token = parts[1].trim();
  return token.length > 0 ? token : null;
}

/**
 * Authenticates requests via signed Bearer JWT and enforces live account status,
 * password-change invalidation, and tokenVersion revocation.
 */
export const authenticate = asyncHandler(async (req, _res, next) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    throw ApiError.unauthorized('Authentication token is required.', 'MISSING_TOKEN');
  }

  let decoded;
  try {
    decoded = verifyToken(token);
  } catch (err) {
    if (err?.name === 'TokenExpiredError') {
      throw ApiError.unauthorized('Authentication token has expired.', 'TOKEN_EXPIRED');
    }
    throw ApiError.unauthorized('Invalid authentication token.', 'INVALID_TOKEN');
  }

  if (!decoded?.sub || !isValidObjectId(String(decoded.sub))) {
    throw ApiError.unauthorized('Invalid authentication token payload.', 'INVALID_TOKEN');
  }

  const user = await User.findById(decoded.sub).select('+tokenVersion +accessChangedAt').populate([
    { path: 'department', select: 'name code isActive' },
    { path: 'supplier', select: 'companyName supplierCode status' },
  ]);

  if (!user) {
    throw ApiError.unauthorized('Account associated with this token no longer exists.', 'ACCOUNT_NOT_FOUND');
  }

  if (user.status !== USER_STATUS.ACTIVE) {
    throw ApiError.forbidden(
      `Account is ${user.status}. Please contact an administrator.`,
      'ACCOUNT_INACTIVE'
    );
  }

  // Reject tokens issued before password change
  if (user.hasPasswordChangedAfter(decoded.iat)) {
    throw ApiError.unauthorized(
      'Password was recently changed. Please sign in again.',
      'TOKEN_INVALIDATED'
    );
  }

  // Reject tokens issued before tokenVersion bump (password reset, status or role change)
  if (
    !Number.isInteger(decoded.tv) ||
    decoded.tv !== (user.tokenVersion || 0)
  ) {
    throw ApiError.unauthorized(
      'Session is no longer valid. Please sign in again.',
      'TOKEN_INVALIDATED'
    );
  }

  // Attach sanitized authenticated user context (never expose passwordHash or tokenVersion)
  req.user = user;
  req.auth = {
    userId: user._id.toString(),
    role: user.role,
    departmentId: user.department?._id?.toString() || null,
    supplierId: user.supplier?._id?.toString() || null,
    jti: decoded.jti || null,
  };

  next();
});
