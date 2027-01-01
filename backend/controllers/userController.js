import User from '../models/User.js';
import Department from '../models/Department.js';
import Supplier from '../models/Supplier.js';
import { ApiError, sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  AUDIT_ACTIONS,
  ENTITY_TYPES,
  ROLES,
  ROLE_VALUES,
  USER_STATUS,
  USER_STATUS_VALUES,
} from '../utils/constants.js';
import {
  buildSafeRegex,
  isValidObjectId,
  parsePagination,
  parseSort,
  pickAllowedFields,
} from '../utils/queryHelpers.js';
import { recordAuditEvent } from '../services/auditService.js';
import { updateUserAllowedFields } from '../validators/userValidator.js';

const USER_SORT_FIELDS = ['name', 'email', 'role', 'status', 'createdAt', 'updatedAt', 'lastLoginAt'];

async function validateDepartmentAndSupplierRefs({ role, departmentId, supplierId }) {
  if (role === ROLES.SUPPLIER) {
    if (departmentId) {
      throw ApiError.badRequest('Supplier accounts cannot be assigned to an internal department.');
    }
    if (!supplierId) {
      throw ApiError.badRequest('Supplier accounts must be linked to a valid supplier profile.');
    }
    const supplierExists = await Supplier.exists({ _id: supplierId });
    if (!supplierExists) {
      throw ApiError.badRequest('Referenced supplier does not exist.');
    }
    return;
  }

  if (supplierId) {
    throw ApiError.badRequest('Only supplier role accounts can be linked to a supplier profile.');
  }

  if (departmentId) {
    const deptExists = await Department.exists({ _id: departmentId });
    if (!deptExists) {
      throw ApiError.badRequest('Referenced department does not exist.');
    }
  }
}

async function ensureNotLastActiveAdmin(targetUser, actionDescription) {
  if (targetUser.role === ROLES.ADMIN && targetUser.status === USER_STATUS.ACTIVE) {
    const activeAdminCount = await User.countDocuments({
      role: ROLES.ADMIN,
      status: USER_STATUS.ACTIVE,
      _id: { $ne: targetUser._id },
    });
    if (activeAdminCount === 0) {
      throw ApiError.conflict(`Cannot ${actionDescription} the final active administrator account.`);
    }
  }
}

/**
 * GET /api/v1/users
 */
export const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, USER_SORT_FIELDS, { createdAt: -1 });

  const filter = {};

  if (req.query.role) {
    if (!ROLE_VALUES.includes(req.query.role)) {
      throw ApiError.badRequest('Invalid role filter.');
    }
    filter.role = req.query.role;
  }

  if (req.query.status) {
    if (!USER_STATUS_VALUES.includes(req.query.status)) {
      throw ApiError.badRequest('Invalid status filter.');
    }
    filter.status = req.query.status;
  }

  if (req.query.department) {
    if (!isValidObjectId(String(req.query.department))) {
      throw ApiError.badRequest('Invalid department filter ID.');
    }
    filter.department = req.query.department;
  }

  const searchRegex = buildSafeRegex(req.query.search);
  if (searchRegex) {
    filter.$or = [{ name: searchRegex }, { email: searchRegex }, { employeeId: searchRegex }];
  }

  const [items, total] = await Promise.all([
    User.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate([
        { path: 'department', select: 'name code isActive' },
        { path: 'supplier', select: 'companyName supplierCode status' },
      ]),
    User.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Users retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * POST /api/v1/users
 */
export const createUser = asyncHandler(async (req, res) => {
  const role = req.body.role || ROLES.EMPLOYEE;
  const department = req.body.department ?? null;
  const supplier = req.body.supplier ?? null;

  await validateDepartmentAndSupplierRefs({
    role,
    departmentId: department,
    supplierId: supplier,
  });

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
    role,
    status: req.body.status || USER_STATUS.ACTIVE,
    department: role === ROLES.SUPPLIER ? null : department,
    supplier: role === ROLES.SUPPLIER ? supplier : null,
    employeeId: req.body.employeeId ? req.body.employeeId.trim().toUpperCase() : undefined,
    phone: req.body.phone || undefined,
    createdBy: req.user._id,
  });

  const populated = await User.findById(user._id).populate([
    { path: 'department', select: 'name code isActive' },
    { path: 'supplier', select: 'companyName supplierCode status' },
  ]);

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.CREATE,
    entityType: ENTITY_TYPES.USER,
    entityId: user._id,
    updatedState: populated,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'User created successfully.',
    data: populated,
  });
});

/**
 * GET /api/v1/users/:id
 */
export const getUserById = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).populate([
    { path: 'department', select: 'name code isActive' },
    { path: 'supplier', select: 'companyName supplierCode status' },
  ]);

  if (!user) {
    throw ApiError.notFound('User not found.');
  }

  return sendSuccess(res, {
    message: 'User retrieved successfully.',
    data: user,
  });
});

/**
 * PATCH /api/v1/users/:id
 */
export const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('+tokenVersion');
  if (!user) {
    throw ApiError.notFound('User not found.');
  }

  const previousState = user.toObject();
  const updates = pickAllowedFields(req.body, updateUserAllowedFields);

  const nextDepartment =
    Object.prototype.hasOwnProperty.call(updates, 'department') ? updates.department : user.department;
  const nextSupplier =
    Object.prototype.hasOwnProperty.call(updates, 'supplier') ? updates.supplier : user.supplier;

  await validateDepartmentAndSupplierRefs({
    role: user.role,
    departmentId: nextDepartment,
    supplierId: nextSupplier,
  });

  if (String(nextDepartment || '') !== String(user.department || '') ||
      String(nextSupplier || '') !== String(user.supplier || '')) {
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.accessChangedAt = new Date();
  }

  if (Object.prototype.hasOwnProperty.call(updates, 'name')) user.name = updates.name.trim();
  if (Object.prototype.hasOwnProperty.call(updates, 'department')) user.department = updates.department;
  if (Object.prototype.hasOwnProperty.call(updates, 'supplier')) user.supplier = updates.supplier;
  if (Object.prototype.hasOwnProperty.call(updates, 'employeeId')) {
    user.employeeId = updates.employeeId ? updates.employeeId.trim().toUpperCase() : undefined;
  }
  if (Object.prototype.hasOwnProperty.call(updates, 'phone')) user.phone = updates.phone || undefined;
  if (Object.prototype.hasOwnProperty.call(updates, 'profileImage')) {
    user.profileImage = updates.profileImage || null;
  }

  await user.save();

  const populated = await User.findById(user._id).populate([
    { path: 'department', select: 'name code isActive' },
    { path: 'supplier', select: 'companyName supplierCode status' },
  ]);

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: ENTITY_TYPES.USER,
    entityId: user._id,
    previousState,
    updatedState: populated,
  });

  return sendSuccess(res, {
    message: 'User updated successfully.',
    data: populated,
  });
});

/**
 * PATCH /api/v1/users/:id/status
 */
export const updateUserStatus = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('+tokenVersion');
  if (!user) {
    throw ApiError.notFound('User not found.');
  }

  const nextStatus = req.body.status;
  if (user._id.toString() === req.user._id.toString() && nextStatus !== USER_STATUS.ACTIVE) {
    throw ApiError.conflict('You cannot deactivate or suspend your own administrator account.');
  }

  if (nextStatus !== USER_STATUS.ACTIVE) {
    await ensureNotLastActiveAdmin(user, 'deactivate or suspend');
  }

  const previousState = user.toObject();
  user.status = nextStatus;
  if (nextStatus !== USER_STATUS.ACTIVE) {
    // Immediately invalidate active tokens for deactivated/suspended users
    user.tokenVersion = (user.tokenVersion || 0) + 1;
  }
  await user.save();

  await recordAuditEvent({
    req,
    action:
      nextStatus === USER_STATUS.ACTIVE
        ? AUDIT_ACTIONS.ACTIVATE
        : nextStatus === USER_STATUS.SUSPENDED
          ? AUDIT_ACTIONS.SUSPEND
          : AUDIT_ACTIONS.DEACTIVATE,
    entityType: ENTITY_TYPES.USER,
    entityId: user._id,
    previousState: { status: previousState.status },
    updatedState: { status: user.status },
  });

  return sendSuccess(res, {
    message: `User status updated to ${user.status}.`,
    data: user,
  });
});

/**
 * PATCH /api/v1/users/:id/role
 */
export const updateUserRole = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('+tokenVersion');
  if (!user) {
    throw ApiError.notFound('User not found.');
  }

  const nextRole = req.body.role;
  if (user._id.toString() === req.user._id.toString() && nextRole !== ROLES.ADMIN) {
    throw ApiError.conflict('You cannot demote your own administrator account.');
  }

  if (nextRole !== ROLES.ADMIN) {
    await ensureNotLastActiveAdmin(user, 'demote');
  }

  const nextDepartment =
    Object.prototype.hasOwnProperty.call(req.body, 'department')
      ? req.body.department
      : nextRole === ROLES.SUPPLIER
        ? null
        : user.department;
  const nextSupplier =
    Object.prototype.hasOwnProperty.call(req.body, 'supplier')
      ? req.body.supplier
      : nextRole === ROLES.SUPPLIER
        ? user.supplier
        : null;

  await validateDepartmentAndSupplierRefs({
    role: nextRole,
    departmentId: nextDepartment,
    supplierId: nextSupplier,
  });

  const previousState = {
    role: user.role,
    department: user.department,
    supplier: user.supplier,
  };

  if (nextRole !== user.role || String(nextDepartment || '') !== String(user.department || '') ||
      String(nextSupplier || '') !== String(user.supplier || '')) user.accessChangedAt = new Date();
  user.role = nextRole;
  user.department = nextRole === ROLES.SUPPLIER ? null : nextDepartment;
  user.supplier = nextRole === ROLES.SUPPLIER ? nextSupplier : null;
  user.tokenVersion = (user.tokenVersion || 0) + 1;

  await user.save();

  const populated = await User.findById(user._id).populate([
    { path: 'department', select: 'name code isActive' },
    { path: 'supplier', select: 'companyName supplierCode status' },
  ]);

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.ROLE_CHANGE,
    entityType: ENTITY_TYPES.USER,
    entityId: user._id,
    previousState,
    updatedState: {
      role: populated.role,
      department: populated.department?._id || null,
      supplier: populated.supplier?._id || null,
    },
  });

  return sendSuccess(res, {
    message: 'User role updated successfully. Existing sessions for this user have been invalidated.',
    data: populated,
  });
});

/**
 * DELETE /api/v1/users/:id
 * Performs safe account deactivation to preserve procurement audit history.
 */
export const deleteUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('+tokenVersion');
  if (!user) {
    throw ApiError.notFound('User not found.');
  }

  if (user._id.toString() === req.user._id.toString()) {
    throw ApiError.conflict('You cannot deactivate your own administrator account.');
  }

  await ensureNotLastActiveAdmin(user, 'deactivate');

  const previousState = { status: user.status };
  user.status = USER_STATUS.INACTIVE;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.DEACTIVATE,
    entityType: ENTITY_TYPES.USER,
    entityId: user._id,
    previousState,
    updatedState: { status: user.status },
    metadata: { via: 'DELETE /users/:id' },
  });

  return sendSuccess(res, {
    message: 'User deactivated safely to preserve historical records.',
    data: user,
  });
});
