import Department from '../models/Department.js';
import User from '../models/User.js';
import Budget from '../models/Budget.js';
import { ApiError, sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  AUDIT_ACTIONS,
  BUDGET_STATUS,
  ENTITY_TYPES,
  ROLES,
  USER_STATUS,
} from '../utils/constants.js';
import {
  buildSafeRegex,
  parsePagination,
  parseSort,
  pickAllowedFields,
} from '../utils/queryHelpers.js';
import { recordAuditEvent } from '../services/auditService.js';
import { updateDepartmentAllowedFields } from '../validators/departmentValidator.js';

const DEPARTMENT_SORT_FIELDS = ['name', 'code', 'isActive', 'createdAt', 'updatedAt'];

async function validateManagerEligibility(managerId, departmentId = null) {
  if (!managerId) return null;

  const manager = await User.findById(managerId);
  if (!manager) {
    throw ApiError.badRequest('Assigned department manager does not exist.');
  }
  if (manager.status !== USER_STATUS.ACTIVE) {
    throw ApiError.badRequest('Assigned department manager must be an active user.');
  }
  if (![ROLES.MANAGER, ROLES.ADMIN].includes(manager.role)) {
    throw ApiError.badRequest('Department manager must have the "manager" or "admin" role.');
  }

  // Prevent contradictory assignment: user assigned to a different active department
  if (
    manager.role === ROLES.MANAGER &&
    manager.department &&
    (!departmentId || manager.department.toString() !== departmentId.toString())
  ) {
    throw ApiError.conflict(
      'This manager is already assigned to a different department. Reassign the user first.'
    );
  }

  // Prevent a manager from managing multiple active departments simultaneously unless admin
  if (manager.role === ROLES.MANAGER) {
    const existingManaged = await Department.findOne({
      manager: manager._id,
      isActive: true,
      ...(departmentId ? { _id: { $ne: departmentId } } : {}),
    });
    if (existingManaged) {
      throw ApiError.conflict(
        `This manager already manages active department "${existingManaged.name}".`
      );
    }
  }

  return manager;
}

/**
 * GET /api/v1/departments
 */
export const listDepartments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, DEPARTMENT_SORT_FIELDS, { name: 1 });

  const filter = {};
  if (req.query.isActive !== undefined) {
    if (req.query.isActive === 'true') filter.isActive = true;
    else if (req.query.isActive === 'false') filter.isActive = false;
    else throw ApiError.badRequest('isActive filter must be "true" or "false".');
  }

  const searchRegex = buildSafeRegex(req.query.search);
  if (searchRegex) {
    filter.$or = [{ name: searchRegex }, { code: searchRegex }, { description: searchRegex }];
  }

  const [items, total] = await Promise.all([
    Department.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('manager', 'name email role status'),
    Department.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Departments retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * POST /api/v1/departments
 */
export const createDepartment = asyncHandler(async (req, res) => {
  const code = req.body.code.trim().toUpperCase();
  const exists = await Department.exists({ code });
  if (exists) {
    throw ApiError.conflict(`Department code "${code}" is already in use.`, [
      { field: 'code', message: 'Department code must be unique.' },
    ]);
  }

  const manager = await validateManagerEligibility(req.body.manager || null, null);

  const department = await Department.create({
    name: req.body.name.trim(),
    code,
    description: req.body.description || '',
    manager: manager ? manager._id : null,
    isActive: req.body.isActive ?? true,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });

  if (manager && manager.role === ROLES.MANAGER && !manager.department) {
    manager.department = department._id;
    await manager.save({ validateModifiedOnly: true });
  }

  const populated = await Department.findById(department._id).populate(
    'manager',
    'name email role status'
  );

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.CREATE,
    entityType: ENTITY_TYPES.DEPARTMENT,
    entityId: department._id,
    updatedState: populated,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Department created successfully.',
    data: populated,
  });
});

/**
 * GET /api/v1/departments/:id
 */
export const getDepartmentById = asyncHandler(async (req, res) => {
  const department = await Department.findById(req.params.id).populate(
    'manager',
    'name email role status'
  );

  if (!department) {
    throw ApiError.notFound('Department not found.');
  }

  return sendSuccess(res, {
    message: 'Department retrieved successfully.',
    data: department,
  });
});

/**
 * PATCH /api/v1/departments/:id
 */
export const updateDepartment = asyncHandler(async (req, res) => {
  const department = await Department.findById(req.params.id);
  if (!department) {
    throw ApiError.notFound('Department not found.');
  }

  const previousState = department.toObject();
  const updates = pickAllowedFields(req.body, updateDepartmentAllowedFields);

  if (Object.prototype.hasOwnProperty.call(updates, 'code')) {
    const normalizedCode = updates.code.trim().toUpperCase();
    if (normalizedCode !== department.code) {
      const codeExists = await Department.exists({
        code: normalizedCode,
        _id: { $ne: department._id },
      });
      if (codeExists) {
        throw ApiError.conflict(`Department code "${normalizedCode}" is already in use.`, [
          { field: 'code', message: 'Department code must be unique.' },
        ]);
      }
    }
    department.code = normalizedCode;
  }

  let validatedManager = null;
  if (Object.prototype.hasOwnProperty.call(updates, 'manager')) {
    validatedManager = await validateManagerEligibility(updates.manager, department._id);
    department.manager = validatedManager ? validatedManager._id : null;
  }

  if (Object.prototype.hasOwnProperty.call(updates, 'name')) {
    department.name = updates.name.trim();
  }
  if (Object.prototype.hasOwnProperty.call(updates, 'description')) {
    department.description = updates.description ?? '';
  }
  if (Object.prototype.hasOwnProperty.call(updates, 'isActive')) {
    department.isActive = updates.isActive;
  }

  department.updatedBy = req.user._id;
  await department.save();

  if (validatedManager && validatedManager.role === ROLES.MANAGER && !validatedManager.department) {
    validatedManager.department = department._id;
    await validatedManager.save({ validateModifiedOnly: true });
  }

  const populated = await Department.findById(department._id).populate(
    'manager',
    'name email role status'
  );

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: ENTITY_TYPES.DEPARTMENT,
    entityId: department._id,
    previousState,
    updatedState: populated,
  });

  return sendSuccess(res, {
    message: 'Department updated successfully.',
    data: populated,
  });
});

/**
 * DELETE /api/v1/departments/:id
 * Safely deactivates the department to preserve historical records.
 */
export const deleteDepartment = asyncHandler(async (req, res) => {
  const department = await Department.findById(req.params.id);
  if (!department) {
    throw ApiError.notFound('Department not found.');
  }

  const [activeUsers, activeBudgets] = await Promise.all([
    User.countDocuments({ department: department._id, status: USER_STATUS.ACTIVE }),
    Budget.countDocuments({ department: department._id, status: BUDGET_STATUS.ACTIVE }),
  ]);

  const previousState = { isActive: department.isActive };
  department.isActive = false;
  department.updatedBy = req.user._id;
  await department.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.DEACTIVATE,
    entityType: ENTITY_TYPES.DEPARTMENT,
    entityId: department._id,
    previousState,
    updatedState: { isActive: false },
    metadata: { activeUsers, activeBudgets, via: 'DELETE /departments/:id' },
  });

  return sendSuccess(res, {
    message: 'Department deactivated safely to preserve historical records.',
    data: {
      department,
      references: { activeUsers, activeBudgets },
    },
  });
});
