import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { getConfig } from '../config/env.js';
import { ApiError, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { generateToken } from '../utils/generateToken.js';
import {
  AUDIT_ACTIONS,
  ENTITY_TYPES,
  ROLES,
  USER_STATUS,
} from '../utils/constants.js';
import { recordAuditEvent } from '../services/auditService.js';

// Precomputed dummy hash to equalize timing when login email does not exist
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('Dummy!Timing#Guard$2026', 10);

function toSafeUserResponse(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department || null,
    supplier: user.supplier || null,
    employeeId: user.employeeId || null,
    phone: user.phone || null,
    profileImage: user.profileImage || null,
    status: user.status,
    lastLoginAt: user.lastLoginAt || null,
    passwordChangedAt: user.passwordChangedAt || null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/**
 * POST /api/v1/auth/register
 * Disabled by default in enterprise mode unless ALLOW_PUBLIC_REGISTRATION=true.
 * Always forces the lowest-privilege "employee" role.
 */
export const register = asyncHandler(async (req, res) => {
  const config = getConfig();
  if (!config.allowPublicRegistration) {
    throw ApiError.forbidden(
      'Public registration is disabled. Please contact an administrator to provision your account.',
      'REGISTRATION_DISABLED'
    );
  }

  const normalizedEmail = req.body.email.trim().toLowerCase();
  const existing = await User.exists({ email: normalizedEmail });
  if (existing) {
    throw ApiError.conflict('An account with this email already exists.', [
      { field: 'email', message: 'Email is already registered.' },
    ]);
  }

  const user = await User.create({
    name: req.body.name.trim(),
    email: normalizedEmail,
    passwordHash: req.body.password,
    role: ROLES.EMPLOYEE,
    status: USER_STATUS.ACTIVE,
    phone: req.body.phone || undefined,
    employeeId: req.body.employeeId ? req.body.employeeId.trim().toUpperCase() : undefined,
  });

  const token = generateToken(user);

  await recordAuditEvent({
    req,
    actor: user._id,
    actorRole: user.role,
    action: AUDIT_ACTIONS.REGISTER,
    entityType: ENTITY_TYPES.USER,
    entityId: user._id,
    updatedState: {
      email: user.email,
      role: user.role,
      status: user.status,
    },
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Account registered successfully.',
    data: {
      user: toSafeUserResponse(user),
      token,
      tokenType: 'Bearer',
      expiresIn: config.jwt.expiresIn,
    },
  });
});

/**
 * POST /api/v1/auth/login
 */
export const login = asyncHandler(async (req, res) => {
  const config = getConfig();
  const normalizedEmail = req.body.email.trim().toLowerCase();

  const user = await User.findOne({ email: normalizedEmail })
    .select('+passwordHash +tokenVersion')
    .populate([
      { path: 'department', select: 'name code isActive' },
      { path: 'supplier', select: 'companyName supplierCode status' },
    ]);

  if (!user) {
    await bcrypt.compare(req.body.password, DUMMY_PASSWORD_HASH);
    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.LOGIN_FAILED,
      entityType: ENTITY_TYPES.USER,
      metadata: { reason: 'invalid_credentials' },
    });
    throw ApiError.unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  const isPasswordValid = await user.comparePassword(req.body.password);
  if (!isPasswordValid) {
    await recordAuditEvent({
      req,
      actor: user._id,
      actorRole: user.role,
      action: AUDIT_ACTIONS.LOGIN_FAILED,
      entityType: ENTITY_TYPES.USER,
      entityId: user._id,
      metadata: { reason: 'invalid_credentials' },
    });
    throw ApiError.unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  if (user.status !== USER_STATUS.ACTIVE) {
    await recordAuditEvent({
      req,
      actor: user._id,
      actorRole: user.role,
      action: AUDIT_ACTIONS.LOGIN_FAILED,
      entityType: ENTITY_TYPES.USER,
      entityId: user._id,
      metadata: { reason: `account_${user.status}` },
    });
    throw ApiError.forbidden(
      `Your account is currently ${user.status}. Please contact an administrator.`,
      'ACCOUNT_INACTIVE'
    );
  }

  user.lastLoginAt = new Date();
  await user.save({ validateModifiedOnly: true });

  const token = generateToken(user);

  await recordAuditEvent({
    req,
    actor: user._id,
    actorRole: user.role,
    action: AUDIT_ACTIONS.LOGIN_SUCCESS,
    entityType: ENTITY_TYPES.USER,
    entityId: user._id,
  });

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Login successful.',
    data: {
      user: toSafeUserResponse(user),
      token,
      tokenType: 'Bearer',
      expiresIn: config.jwt.expiresIn,
    },
  });
});

/**
 * GET /api/v1/auth/me
 */
export const getMe = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Authenticated user profile retrieved successfully.',
    data: {
      user: toSafeUserResponse(req.user),
    },
  });
});

/**
 * PUT /api/v1/auth/change-password
 * Rotates tokenVersion and passwordChangedAt so all previously issued tokens are invalidated.
 */
export const changePassword = asyncHandler(async (req, res) => {
  const config = getConfig();
  const user = await User.findById(req.user._id).select('+passwordHash +tokenVersion');
  if (!user) {
    throw ApiError.notFound('User account not found.');
  }

  const isCurrentValid = await user.comparePassword(req.body.currentPassword);
  if (!isCurrentValid) {
    throw ApiError.unauthorized('Current password is incorrect.', 'INVALID_CURRENT_PASSWORD');
  }

  user.passwordHash = req.body.newPassword;
  await user.save();

  const freshToken = generateToken(user);

  await recordAuditEvent({
    req,
    actor: user._id,
    actorRole: user.role,
    action: AUDIT_ACTIONS.PASSWORD_CHANGE,
    entityType: ENTITY_TYPES.USER,
    entityId: user._id,
    metadata: { priorTokensInvalidated: true },
  });

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Password changed successfully. Previous sessions have been invalidated.',
    data: {
      token: freshToken,
      tokenType: 'Bearer',
      expiresIn: config.jwt.expiresIn,
    },
  });
});
