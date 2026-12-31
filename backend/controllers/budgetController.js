import Budget from '../models/Budget.js';
import Department from '../models/Department.js';
import { ApiError, sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  AUDIT_ACTIONS,
  BUDGET_STATUS,
  BUDGET_STATUS_VALUES,
  DEFAULT_CURRENCY,
  ENTITY_TYPES,
  ROLES,
} from '../utils/constants.js';
import {
  buildSafeRegex,
  isValidObjectId,
  parsePagination,
  parseSort,
  pickAllowedFields,
} from '../utils/queryHelpers.js';
import { recordAuditEvent } from '../services/auditService.js';
import { canAccessDepartment } from '../middleware/roleMiddleware.js';
import { updateBudgetAllowedFields } from '../validators/budgetValidator.js';

const BUDGET_SORT_FIELDS = [
  'name',
  'fiscalPeriod',
  'allocatedAmountPaise',
  'committedAmountPaise',
  'spentAmountPaise',
  'startDate',
  'endDate',
  'status',
  'createdAt',
  'updatedAt',
];

/**
 * GET /api/v1/budgets
 * Admin / Finance / Procurement can view all budgets.
 * Manager can view only their own department's budgets.
 */
export const listBudgets = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, BUDGET_SORT_FIELDS, { startDate: -1 });

  const filter = {};

  if (req.user.role === ROLES.MANAGER) {
    if (!req.auth.departmentId) {
      return sendPaginated(res, {
        message: 'No department assigned to this manager account.',
        items: [],
        page,
        limit,
        total: 0,
      });
    }
    filter.department = req.auth.departmentId;
  } else if (req.query.department) {
    if (!isValidObjectId(String(req.query.department))) {
      throw ApiError.badRequest('Invalid department filter ID.');
    }
    filter.department = req.query.department;
  }

  if (req.query.status) {
    if (!BUDGET_STATUS_VALUES.includes(req.query.status)) {
      throw ApiError.badRequest('Invalid budget status filter.');
    }
    filter.status = req.query.status;
  }

  if (req.query.fiscalPeriod) {
    filter.fiscalPeriod = String(req.query.fiscalPeriod).trim().toUpperCase();
  }

  const searchRegex = buildSafeRegex(req.query.search);
  if (searchRegex) {
    filter.$or = [{ name: searchRegex }, { fiscalPeriod: searchRegex }, { notes: searchRegex }];
  }

  const [items, total] = await Promise.all([
    Budget.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('department', 'name code isActive'),
    Budget.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Budgets retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * POST /api/v1/budgets
 */
export const createBudget = asyncHandler(async (req, res) => {
  const department = await Department.findById(req.body.department);
  if (!department) {
    throw ApiError.badRequest('Referenced department does not exist.');
  }

  const fiscalPeriod = req.body.fiscalPeriod.trim().toUpperCase();
  const name = req.body.name.trim();

  const duplicate = await Budget.exists({
    department: department._id,
    fiscalPeriod,
    name,
  });
  if (duplicate) {
    throw ApiError.conflict(
      `A budget named "${name}" already exists for this department in ${fiscalPeriod}.`
    );
  }

  const budget = await Budget.create({
    department: department._id,
    name,
    fiscalPeriod,
    allocatedAmountPaise: req.body.allocatedAmountPaise,
    committedAmountPaise: 0,
    spentAmountPaise: 0,
    currency: (req.body.currency || DEFAULT_CURRENCY).toUpperCase(),
    startDate: new Date(req.body.startDate),
    endDate: new Date(req.body.endDate),
    status: req.body.status || BUDGET_STATUS.ACTIVE,
    notes: req.body.notes || '',
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });

  const populated = await Budget.findById(budget._id).populate(
    'department',
    'name code isActive'
  );

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.CREATE,
    entityType: ENTITY_TYPES.BUDGET,
    entityId: budget._id,
    updatedState: populated,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Budget created successfully.',
    data: populated,
  });
});

/**
 * GET /api/v1/budgets/:id
 */
export const getBudgetById = asyncHandler(async (req, res) => {
  const budget = await Budget.findById(req.params.id).populate(
    'department',
    'name code isActive'
  );

  if (!budget) {
    throw ApiError.notFound('Budget not found.');
  }

  const budgetDeptId = budget.department?._id || budget.department;
  if (!canAccessDepartment(req.auth, budgetDeptId)) {
    throw ApiError.forbidden('You do not have permission to view this department budget.');
  }

  return sendSuccess(res, {
    message: 'Budget retrieved successfully.',
    data: budget,
  });
});

/**
 * PATCH /api/v1/budgets/:id
 * Prevents reducing allocatedAmountPaise below committedAmountPaise + spentAmountPaise.
 */
export const updateBudget = asyncHandler(async (req, res) => {
  const budget = await Budget.findById(req.params.id);
  if (!budget) {
    throw ApiError.notFound('Budget not found.');
  }

  const previousState = budget.toObject();
  const updates = pickAllowedFields(req.body, updateBudgetAllowedFields);

  const nextStartDate = updates.startDate ? new Date(updates.startDate) : budget.startDate;
  const nextEndDate = updates.endDate ? new Date(updates.endDate) : budget.endDate;
  if (nextEndDate <= nextStartDate) {
    throw ApiError.badRequest('End date must be after start date.');
  }

  if (Object.prototype.hasOwnProperty.call(updates, 'allocatedAmountPaise')) {
    const utilized = (budget.committedAmountPaise || 0) + (budget.spentAmountPaise || 0);
    if (updates.allocatedAmountPaise < utilized) {
      throw ApiError.conflict(
        `Allocated amount cannot be reduced below utilized amount (${utilized} paise committed + spent).`
      );
    }
    budget.allocatedAmountPaise = updates.allocatedAmountPaise;
  }

  if (Object.prototype.hasOwnProperty.call(updates, 'name')) budget.name = updates.name.trim();
  if (Object.prototype.hasOwnProperty.call(updates, 'fiscalPeriod')) {
    budget.fiscalPeriod = updates.fiscalPeriod.trim().toUpperCase();
  }
  if (Object.prototype.hasOwnProperty.call(updates, 'currency')) {
    budget.currency = updates.currency.trim().toUpperCase();
  }
  if (Object.prototype.hasOwnProperty.call(updates, 'startDate')) budget.startDate = nextStartDate;
  if (Object.prototype.hasOwnProperty.call(updates, 'endDate')) budget.endDate = nextEndDate;
  if (Object.prototype.hasOwnProperty.call(updates, 'status')) budget.status = updates.status;
  if (Object.prototype.hasOwnProperty.call(updates, 'notes')) budget.notes = updates.notes ?? '';

  budget.updatedBy = req.user._id;
  await budget.save();

  const populated = await Budget.findById(budget._id).populate(
    'department',
    'name code isActive'
  );

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: ENTITY_TYPES.BUDGET,
    entityId: budget._id,
    previousState,
    updatedState: populated,
  });

  return sendSuccess(res, {
    message: 'Budget updated successfully.',
    data: populated,
  });
});

/**
 * DELETE /api/v1/budgets/:id
 * Performs safe deactivation by closing the budget to preserve financial history.
 */
export const deleteBudget = asyncHandler(async (req, res) => {
  const budget = await Budget.findById(req.params.id);
  if (!budget) {
    throw ApiError.notFound('Budget not found.');
  }

  const previousState = { status: budget.status };
  budget.status = BUDGET_STATUS.CLOSED;
  budget.updatedBy = req.user._id;
  await budget.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.DEACTIVATE,
    entityType: ENTITY_TYPES.BUDGET,
    entityId: budget._id,
    previousState,
    updatedState: { status: budget.status },
    metadata: { via: 'DELETE /budgets/:id' },
  });

  return sendSuccess(res, {
    message: 'Budget closed safely to preserve financial history.',
    data: budget,
  });
});
