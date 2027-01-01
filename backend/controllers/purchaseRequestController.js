import PurchaseRequest from '../models/PurchaseRequest.js';
import Department from '../models/Department.js';
import Product from '../models/Product.js';
import { ApiError, sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  AUDIT_ACTIONS,
  DEFAULT_CURRENCY,
  ENTITY_TYPES,
  NOTIFICATION_TYPES,
  PURCHASE_REQUEST_PRIORITY,
  PURCHASE_REQUEST_PRIORITY_VALUES,
  PURCHASE_REQUEST_STATUS,
  PURCHASE_REQUEST_STATUS_VALUES,
  ROLES,
} from '../utils/constants.js';
import { multiplyQuantityByUnitPricePaise } from '../utils/calculateTotals.js';
import { generateUniqueIdentifier } from '../utils/generateOrderNumber.js';
import {
  buildSafeRegex,
  isValidObjectId,
  parsePagination,
  parseSort,
} from '../utils/queryHelpers.js';
import {
  checkIdempotency,
  extractIdempotencyKey,
  runInTransaction,
  saveIdempotencyResult,
} from '../utils/transaction.js';
import {
  findEligibleBudgetForDepartment,
  releaseBudgetReservation,
  reserveBudget,
} from '../services/budgetService.js';
import { detectDuplicatePurchaseRequests } from '../services/duplicateDetectionService.js';
import { createNotification, notifyRoles } from '../services/notificationService.js';
import { recordAuditEvent } from '../services/auditService.js';

const PR_SORT_FIELDS = [
  'requestNumber',
  'title',
  'estimatedTotalPaise',
  'priority',
  'status',
  'requiredDeliveryDate',
  'createdAt',
  'updatedAt',
];

const PR_TRANSITIONS = Object.freeze({
  [PURCHASE_REQUEST_STATUS.DRAFT]: [
    PURCHASE_REQUEST_STATUS.PENDING,
    PURCHASE_REQUEST_STATUS.CANCELLED,
  ],
  [PURCHASE_REQUEST_STATUS.PENDING]: [
    PURCHASE_REQUEST_STATUS.APPROVED,
    PURCHASE_REQUEST_STATUS.REJECTED,
    PURCHASE_REQUEST_STATUS.CANCELLED,
  ],
  [PURCHASE_REQUEST_STATUS.APPROVED]: [
    PURCHASE_REQUEST_STATUS.ORDERED,
    PURCHASE_REQUEST_STATUS.CANCELLED,
  ],
  [PURCHASE_REQUEST_STATUS.REJECTED]: [],
  [PURCHASE_REQUEST_STATUS.ORDERED]: [],
  [PURCHASE_REQUEST_STATUS.CANCELLED]: [],
});

function assertTransitionAllowed(fromStatus, toStatus) {
  const allowed = PR_TRANSITIONS[fromStatus] || [];
  if (!allowed.includes(toStatus)) {
    throw ApiError.conflict(
      `Invalid purchase request transition from "${fromStatus}" to "${toStatus}".`,
      [],
      'INVALID_STATUS_TRANSITION'
    );
  }
}

async function resolveAndPriceItems(rawItems, currency) {
  const productIds = [...new Set(rawItems.map((i) => i.product).filter(Boolean).map(String))];
  const productsMap = new Map();

  if (productIds.length > 0) {
    const products = await Product.find({ _id: { $in: productIds } });
    if (products.length !== productIds.length) {
      throw ApiError.badRequest('One or more referenced products do not exist.');
    }
    for (const p of products) {
      if (!p.isActive) {
        throw ApiError.badRequest(`Product "${p.name}" (${p.sku}) is inactive and cannot be requested.`);
      }
      if (p.currency !== currency) {
        throw ApiError.badRequest(
          `Product "${p.name}" uses currency ${p.currency}, incompatible with request currency ${currency}.`
        );
      }
      productsMap.set(p._id.toString(), p);
    }
  }

  let estimatedTotalPaise = 0;
  const resolvedItems = rawItems.map((item, idx) => {
    const product = item.product ? productsMap.get(String(item.product)) : null;
    const description = item.description?.trim() || product?.name || '';
    if (!description) {
      throw ApiError.badRequest(`Item at index ${idx} requires a product or description.`);
    }

    const unitPricePaise =
      item.estimatedUnitPricePaise !== undefined
        ? item.estimatedUnitPricePaise
        : product?.referenceUnitPricePaise;
    if (unitPricePaise === undefined || !Number.isSafeInteger(unitPricePaise) || unitPricePaise < 0) {
      throw ApiError.badRequest(
        `Item at index ${idx} requires a valid estimatedUnitPricePaise or linked product.`
      );
    }

    const lineTotalPaise = multiplyQuantityByUnitPricePaise(item.quantity, unitPricePaise);
    estimatedTotalPaise += lineTotalPaise;
    if (!Number.isSafeInteger(estimatedTotalPaise)) {
      throw ApiError.badRequest('Estimated total exceeds safe integer range.');
    }

    return {
      product: product ? product._id : null,
      description,
      unitOfMeasurement: item.unitOfMeasurement || product?.unitOfMeasurement || 'unit',
      quantity: item.quantity,
      estimatedUnitPricePaise: unitPricePaise,
      estimatedLineTotalPaise: lineTotalPaise,
      notes: item.notes || '',
    };
  });

  return { resolvedItems, estimatedTotalPaise };
}

function canViewPurchaseRequest(auth, pr) {
  if ([ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER, ROLES.FINANCE_OFFICER].includes(auth.role)) {
    return true;
  }
  const prDeptId = pr.department?._id?.toString() || pr.department?.toString();
  const prRequesterId = pr.requestedBy?._id?.toString() || pr.requestedBy?.toString();

  if (auth.role === ROLES.MANAGER) {
    return auth.departmentId && prDeptId === auth.departmentId;
  }
  if (auth.role === ROLES.EMPLOYEE) {
    return prRequesterId === auth.userId;
  }
  return false;
}

/**
 * GET /api/v1/purchase-requests
 */
export const listPurchaseRequests = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, PR_SORT_FIELDS, { createdAt: -1 });
  const filter = {};

  if (req.user.role === ROLES.EMPLOYEE) {
    filter.requestedBy = req.user._id;
  } else if (req.user.role === ROLES.MANAGER) {
    if (!req.auth.departmentId) {
      return sendPaginated(res, { message: 'No department assigned.', items: [], page, limit, total: 0 });
    }
    filter.department = req.auth.departmentId;
  } else if (req.query.department) {
    if (!isValidObjectId(String(req.query.department))) {
      throw ApiError.badRequest('Invalid department filter ID.');
    }
    filter.department = req.query.department;
  }

  if (req.query.status) {
    if (!PURCHASE_REQUEST_STATUS_VALUES.includes(req.query.status)) {
      throw ApiError.badRequest('Invalid status filter.');
    }
    filter.status = req.query.status;
  }

  if (req.query.priority) {
    if (!PURCHASE_REQUEST_PRIORITY_VALUES.includes(req.query.priority)) {
      throw ApiError.badRequest('Invalid priority filter.');
    }
    filter.priority = req.query.priority;
  }

  const searchRegex = buildSafeRegex(req.query.search);
  if (searchRegex) {
    filter.$or = [{ requestNumber: searchRegex }, { title: searchRegex }, { businessJustification: searchRegex }];
  }

  const [items, total] = await Promise.all([
    PurchaseRequest.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate([
        { path: 'requestedBy', select: 'name email role' },
        { path: 'department', select: 'name code' },
        { path: 'budget', select: 'name fiscalPeriod currency' },
      ]),
    PurchaseRequest.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Purchase requests retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * GET /api/v1/purchase-requests/pending-approvals
 */
export const listPendingApprovals = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, PR_SORT_FIELDS, { createdAt: 1 });
  const filter = { status: PURCHASE_REQUEST_STATUS.PENDING };

  if (req.user.role === ROLES.MANAGER) {
    if (!req.auth.departmentId) {
      return sendPaginated(res, { message: 'No department assigned.', items: [], page, limit, total: 0 });
    }
    filter.department = req.auth.departmentId;
  } else if (req.query.department) {
    if (!isValidObjectId(String(req.query.department))) {
      throw ApiError.badRequest('Invalid department filter ID.');
    }
    filter.department = req.query.department;
  }

  const [items, total] = await Promise.all([
    PurchaseRequest.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate([
        { path: 'requestedBy', select: 'name email role' },
        { path: 'department', select: 'name code' },
      ]),
    PurchaseRequest.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Pending approvals retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * POST /api/v1/purchase-requests
 */
export const createPurchaseRequest = asyncHandler(async (req, res) => {
  const idempotencyKey = extractIdempotencyKey(req);
  const scope = 'purchase-request:create';

  const identity = { key: idempotencyKey, scope, actor: req.user._id, payload: req.body };
  const replayCheck = await checkIdempotency(identity);
  if (replayCheck.replay) return res.status(replayCheck.status).json(replayCheck.body);

  const departmentId =
    req.user.role === ROLES.ADMIN && req.body.department
      ? req.body.department
      : req.auth.departmentId;

  if (!departmentId) {
    throw ApiError.badRequest('A valid department is required to create a purchase request.');
  }

  if (
    req.user.role !== ROLES.ADMIN &&
    req.auth.departmentId &&
    String(departmentId) !== req.auth.departmentId
  ) {
    throw ApiError.forbidden('You can only create purchase requests for your own department.');
  }

  const department = await Department.findById(departmentId);
  if (!department || !department.isActive) {
    throw ApiError.badRequest('Referenced department does not exist or is inactive.');
  }

  const currency = (req.body.currency || DEFAULT_CURRENCY).toUpperCase();
  const { resolvedItems, estimatedTotalPaise } = await resolveAndPriceItems(req.body.items, currency);

  const duplicateMatches = await detectDuplicatePurchaseRequests({
    departmentId: department._id,
    requestedById: req.user._id,
    userRole: req.user.role,
    items: resolvedItems,
    requiredDeliveryDate: req.body.requiredDeliveryDate,
  });

  const requestNumber = await generateUniqueIdentifier({
    prefix: 'PR',
    Model: PurchaseRequest,
    field: 'requestNumber',
  });

  // A concurrent key collision must roll back the draft and its audit event.
  const persist = async (session = null) => {
    const pr = new PurchaseRequest({
      requestNumber,
      requestedBy: req.user._id,
      department: department._id,
      title: req.body.title.trim(),
      businessJustification: req.body.businessJustification.trim(),
      items: resolvedItems,
      currency,
      estimatedTotalPaise,
      priority: req.body.priority || PURCHASE_REQUEST_PRIORITY.MEDIUM,
      requiredDeliveryDate: new Date(req.body.requiredDeliveryDate),
      status: PURCHASE_REQUEST_STATUS.DRAFT,
      assignedApprover: department.manager || null,
      duplicateWarningAcknowledged: Boolean(req.body.acknowledgeDuplicate),
      duplicateMatches: duplicateMatches.map((m) => ({
        purchaseRequest: m.purchaseRequest,
        requestNumber: m.requestNumber,
        similarityType: m.similarityType,
        score: m.score,
      })),
    });

    await pr.save({ session });
    await recordAuditEvent({
      session,
      req,
      action: AUDIT_ACTIONS.CREATE,
      entityType: ENTITY_TYPES.PURCHASE_REQUEST,
      entityId: pr._id,
      updatedState: {
        requestNumber: pr.requestNumber,
        department: pr.department,
        estimatedTotalPaise: pr.estimatedTotalPaise,
        status: pr.status,
        duplicateCount: duplicateMatches.length,
      },
    });

    const responseBody = {
      success: true,
      message:
        duplicateMatches.length > 0
          ? 'Purchase request draft created with duplicate warnings.'
          : 'Purchase request draft created successfully.',
      data: {
        purchaseRequest: pr,
        duplicateWarnings: duplicateMatches,
      },
    };

    if (idempotencyKey) {
      await saveIdempotencyResult({
        key: idempotencyKey,
        scope,
        actor: req.user._id,
        session,
        requestHash: replayCheck.requestHash,
        responseStatus: 201,
        responseBody,
      });
    }

    return responseBody;
  };

  let responseBody;
  try {
    responseBody = idempotencyKey ? await runInTransaction(persist) : await persist();
  } catch (err) {
    if (!idempotencyKey || err.code !== 11000) throw err;
    const winner = await checkIdempotency(identity);
    if (!winner.replay) throw err;
    return res.status(winner.status).json(winner.body);
  }
  return res.status(201).json(responseBody);
});

/**
 * GET /api/v1/purchase-requests/:id
 */
export const getPurchaseRequestById = asyncHandler(async (req, res) => {
  const pr = await PurchaseRequest.findById(req.params.id).populate([
    { path: 'requestedBy', select: 'name email role' },
    { path: 'department', select: 'name code manager' },
    { path: 'assignedApprover', select: 'name email role' },
    { path: 'budget', select: req.auth.role === ROLES.EMPLOYEE
      ? 'name fiscalPeriod currency'
      : 'name fiscalPeriod currency allocatedAmountPaise committedAmountPaise spentAmountPaise' },
    { path: 'items.product', select: 'name sku category unitOfMeasurement' },
    { path: 'approvalHistory.actor', select: 'name email role' },
  ]);

  if (!pr) throw ApiError.notFound('Purchase request not found.');
  if (!canViewPurchaseRequest(req.auth, pr)) {
    throw ApiError.forbidden('You do not have permission to view this purchase request.');
  }

  return sendSuccess(res, {
    message: 'Purchase request retrieved successfully.',
    data: pr,
  });
});

/**
 * PATCH /api/v1/purchase-requests/:id
 * Only draft requests can be modified by their requester or an admin.
 */
export const updatePurchaseRequest = asyncHandler(async (req, res) => {
  const pr = await PurchaseRequest.findById(req.params.id);
  if (!pr) throw ApiError.notFound('Purchase request not found.');

  const isOwner = pr.requestedBy.toString() === req.auth.userId;
  if (!isOwner && req.user.role !== ROLES.ADMIN) {
    throw ApiError.forbidden('You do not have permission to modify this purchase request.');
  }

  if (pr.status !== PURCHASE_REQUEST_STATUS.DRAFT) {
    throw ApiError.conflict(
      'Only draft purchase requests can be modified. Cancel and recreate or request an amendment.'
    );
  }

  const previousState = pr.toObject();
  const currency = req.body.currency ? req.body.currency.toUpperCase() : pr.currency;

  if (req.body.title !== undefined) pr.title = req.body.title.trim();
  if (req.body.businessJustification !== undefined) {
    pr.businessJustification = req.body.businessJustification.trim();
  }
  if (req.body.priority !== undefined) pr.priority = req.body.priority;
  if (req.body.requiredDeliveryDate !== undefined) {
    pr.requiredDeliveryDate = new Date(req.body.requiredDeliveryDate);
  }
  if (req.body.currency !== undefined) pr.currency = currency;

  let duplicateWarnings = [];
  if (req.body.items !== undefined) {
    const { resolvedItems, estimatedTotalPaise } = await resolveAndPriceItems(req.body.items, currency);
    pr.items = resolvedItems;
    pr.estimatedTotalPaise = estimatedTotalPaise;
    duplicateWarnings = await detectDuplicatePurchaseRequests({
      departmentId: pr.department,
      requestedById: pr.requestedBy,
      userRole: req.user.role,
      items: resolvedItems,
      requiredDeliveryDate: pr.requiredDeliveryDate,
      excludeRequestId: pr._id,
    });
    pr.duplicateMatches = duplicateWarnings.map((m) => ({
      purchaseRequest: m.purchaseRequest,
      requestNumber: m.requestNumber,
      similarityType: m.similarityType,
      score: m.score,
    }));
  }

  if (req.body.acknowledgeDuplicate !== undefined) {
    pr.duplicateWarningAcknowledged = Boolean(req.body.acknowledgeDuplicate);
  }

  await pr.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: ENTITY_TYPES.PURCHASE_REQUEST,
    entityId: pr._id,
    previousState: {
      title: previousState.title,
      estimatedTotalPaise: previousState.estimatedTotalPaise,
      priority: previousState.priority,
    },
    updatedState: {
      title: pr.title,
      estimatedTotalPaise: pr.estimatedTotalPaise,
      priority: pr.priority,
    },
  });

  return sendSuccess(res, {
    message: 'Purchase request updated successfully.',
    data: { purchaseRequest: pr, duplicateWarnings },
  });
});

/**
 * POST /api/v1/purchase-requests/:id/submit
 */
export const submitPurchaseRequest = asyncHandler(async (req, res) => {
  const result = await runInTransaction(async (session) => {
    const pr = await PurchaseRequest.findById(req.params.id).session(session);
    if (!pr) throw ApiError.notFound('Purchase request not found.');

    const isOwner = pr.requestedBy.toString() === req.auth.userId;
    if (!isOwner && req.user.role !== ROLES.ADMIN) {
      throw ApiError.forbidden('Only the requester or an administrator can submit this request.');
    }

    assertTransitionAllowed(pr.status, PURCHASE_REQUEST_STATUS.PENDING);

    pr.status = PURCHASE_REQUEST_STATUS.PENDING;
    pr.submittedAt = new Date();
    pr.approvalHistory.push({
      actor: req.user._id,
      role: req.user.role,
      action: 'submitted',
      comments: 'Submitted for approval.',
      actedAt: pr.submittedAt,
    });
    await pr.save({ session });

    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.SUBMIT,
      entityType: ENTITY_TYPES.PURCHASE_REQUEST,
      entityId: pr._id,
      previousState: { status: PURCHASE_REQUEST_STATUS.DRAFT },
      updatedState: { status: pr.status, estimatedTotalPaise: pr.estimatedTotalPaise },
      session,
    });

    await notifyRoles({
      roles: [ROLES.MANAGER],
      departmentId: pr.department,
      excludeUserIds: [req.user._id],
      title: `Approval required: ${pr.requestNumber}`,
      message: `${pr.title} (${pr.estimatedTotalPaise} paise) is awaiting your approval.`,
      type: NOTIFICATION_TYPES.ACTION_REQUIRED,
      relatedEntityType: ENTITY_TYPES.PURCHASE_REQUEST,
      relatedEntityId: pr._id,
      session,
    });

    await notifyRoles({
      roles: [ROLES.ADMIN],
      excludeUserIds: [req.user._id],
      title: `New purchase request submitted: ${pr.requestNumber}`,
      message: `${pr.title} has been submitted for approval.`,
      type: NOTIFICATION_TYPES.APPROVAL,
      relatedEntityType: ENTITY_TYPES.PURCHASE_REQUEST,
      relatedEntityId: pr._id,
      session,
    });

    return pr;
  });

  return sendSuccess(res, {
    message: 'Purchase request submitted for approval.',
    data: result,
  });
});

/**
 * POST /api/v1/purchase-requests/:id/approve
 * Atomically validates department budget and reserves estimatedTotalPaise inside a transaction.
 */
export const approvePurchaseRequest = asyncHandler(async (req, res) => {
  const idempotencyKey = extractIdempotencyKey(req);
  const scope = `purchase-request:approve:${req.params.id}`;

  const result = await runInTransaction(async (session) => {
    const replayCheck = await checkIdempotency({
      key: idempotencyKey,
      scope,
      actor: req.user._id,
      payload: req.body || {},
      session,
    });
    if (replayCheck.replay) {
      return { replayed: true, status: replayCheck.status, body: replayCheck.body };
    }

    const pr = await PurchaseRequest.findById(req.params.id).session(session);
    if (!pr) throw ApiError.notFound('Purchase request not found.');

    if (pr.requestedBy.toString() === req.auth.userId) {
      throw ApiError.forbidden('Requesters cannot approve their own purchase requests.', 'SELF_APPROVAL_FORBIDDEN');
    }

    if (req.user.role === ROLES.MANAGER && String(pr.department) !== req.auth.departmentId) {
      throw ApiError.forbidden('Managers can only approve requests within their own department.');
    }

    assertTransitionAllowed(pr.status, PURCHASE_REQUEST_STATUS.APPROVED);

    if (pr.reservedAmountPaise > 0) {
      throw ApiError.conflict('Budget has already been reserved for this purchase request.');
    }

    const budget = await findEligibleBudgetForDepartment({
      departmentId: pr.department,
      currency: pr.currency,
      budgetId: req.body?.budgetId || null,
      effectiveDate: new Date(),
      session,
    });

    if (!budget) {
      throw ApiError.conflict(
        `No active ${pr.currency} budget found covering this department and fiscal period.`,
        [],
        'NO_ELIGIBLE_BUDGET'
      );
    }

    let budgetSummary = null;
    if (pr.estimatedTotalPaise > 0) {
      budgetSummary = await reserveBudget({
        budgetId: budget._id,
        amountPaise: pr.estimatedTotalPaise,
        session,
      });
    }

    const now = new Date();
    pr.status = PURCHASE_REQUEST_STATUS.APPROVED;
    pr.approvedAt = now;
    pr.assignedApprover = req.user._id;
    pr.budget = budget._id;
    pr.reservedAmountPaise = pr.estimatedTotalPaise;
    pr.approvalHistory.push({
      actor: req.user._id,
      role: req.user.role,
      action: 'approved',
      comments: req.body?.comments || '',
      actedAt: now,
    });
    await pr.save({ session });

    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.APPROVE,
      entityType: ENTITY_TYPES.PURCHASE_REQUEST,
      entityId: pr._id,
      previousState: { status: PURCHASE_REQUEST_STATUS.PENDING, reservedAmountPaise: 0 },
      updatedState: {
        status: pr.status,
        budget: budget._id,
        reservedAmountPaise: pr.reservedAmountPaise,
      },
      session,
    });

    if (pr.reservedAmountPaise > 0) {
      await recordAuditEvent({
        req,
        action: AUDIT_ACTIONS.BUDGET_RESERVE,
        entityType: ENTITY_TYPES.BUDGET,
        entityId: budget._id,
        updatedState: budgetSummary,
        metadata: { purchaseRequest: pr.requestNumber, amountPaise: pr.reservedAmountPaise },
        session,
      });
    }

    await createNotification({
      recipient: pr.requestedBy,
      title: `Request approved: ${pr.requestNumber}`,
      message: `Your purchase request "${pr.title}" was approved and budget was reserved.`,
      type: NOTIFICATION_TYPES.APPROVAL,
      relatedEntityType: ENTITY_TYPES.PURCHASE_REQUEST,
      relatedEntityId: pr._id,
      session,
    });

    await notifyRoles({
      roles: [ROLES.PROCUREMENT_OFFICER],
      title: `Ready for sourcing: ${pr.requestNumber}`,
      message: `Approved request "${pr.title}" is ready for supplier quotations.`,
      type: NOTIFICATION_TYPES.ACTION_REQUIRED,
      relatedEntityType: ENTITY_TYPES.PURCHASE_REQUEST,
      relatedEntityId: pr._id,
      session,
    });

    const responseBody = {
      success: true,
      message: 'Purchase request approved and budget reserved successfully.',
      data: { purchaseRequest: pr, budget: budgetSummary },
    };

    if (idempotencyKey) {
      await saveIdempotencyResult({
        key: idempotencyKey,
        scope,
        actor: req.user._id,
        requestHash: replayCheck.requestHash,
        responseStatus: 200,
        responseBody,
        session,
      });
    }

    return { replayed: false, status: 200, body: responseBody };
  });

  return res.status(result.status).json(result.body);
});

/**
 * POST /api/v1/purchase-requests/:id/reject
 */
export const rejectPurchaseRequest = asyncHandler(async (req, res) => {
  const result = await runInTransaction(async (session) => {
    const pr = await PurchaseRequest.findById(req.params.id).session(session);
    if (!pr) throw ApiError.notFound('Purchase request not found.');

    if (pr.requestedBy.toString() === req.auth.userId) {
      throw ApiError.forbidden('Requesters cannot reject their own purchase requests via the approval action.');
    }

    if (req.user.role === ROLES.MANAGER && String(pr.department) !== req.auth.departmentId) {
      throw ApiError.forbidden('Managers can only reject requests within their own department.');
    }

    assertTransitionAllowed(pr.status, PURCHASE_REQUEST_STATUS.REJECTED);

    if (pr.budget && pr.reservedAmountPaise > 0) {
      await releaseBudgetReservation({
        budgetId: pr.budget,
        amountPaise: pr.reservedAmountPaise,
        session,
      });
      pr.reservedAmountPaise = 0;
    }

    const now = new Date();
    pr.status = PURCHASE_REQUEST_STATUS.REJECTED;
    pr.rejectedAt = now;
    pr.rejectionReason = req.body.reason.trim();
    pr.approvalHistory.push({
      actor: req.user._id,
      role: req.user.role,
      action: 'rejected',
      comments: pr.rejectionReason,
      actedAt: now,
    });
    await pr.save({ session });

    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.REJECT,
      entityType: ENTITY_TYPES.PURCHASE_REQUEST,
      entityId: pr._id,
      previousState: { status: PURCHASE_REQUEST_STATUS.PENDING },
      updatedState: { status: pr.status, rejectionReason: pr.rejectionReason },
      session,
    });

    await createNotification({
      recipient: pr.requestedBy,
      title: `Request rejected: ${pr.requestNumber}`,
      message: `Your purchase request "${pr.title}" was rejected: ${pr.rejectionReason}`,
      type: NOTIFICATION_TYPES.REJECTION,
      relatedEntityType: ENTITY_TYPES.PURCHASE_REQUEST,
      relatedEntityId: pr._id,
      session,
    });

    return pr;
  });

  return sendSuccess(res, {
    message: 'Purchase request rejected.',
    data: result,
  });
});

/**
 * POST /api/v1/purchase-requests/:id/cancel
 * Releases any reserved budget atomically exactly once.
 */
export const cancelPurchaseRequest = asyncHandler(async (req, res) => {
  const result = await runInTransaction(async (session) => {
    const pr = await PurchaseRequest.findById(req.params.id).session(session);
    if (!pr) throw ApiError.notFound('Purchase request not found.');

    const isOwner = pr.requestedBy.toString() === req.auth.userId;
    const isDeptManager =
      req.user.role === ROLES.MANAGER && String(pr.department) === req.auth.departmentId;
    if (!isOwner && !isDeptManager && req.user.role !== ROLES.ADMIN) {
      throw ApiError.forbidden('You do not have permission to cancel this purchase request.');
    }

    assertTransitionAllowed(pr.status, PURCHASE_REQUEST_STATUS.CANCELLED);

    const previousStatus = pr.status;
    let releasedAmountPaise = 0;

    if (pr.budget && pr.reservedAmountPaise > 0) {
      releasedAmountPaise = pr.reservedAmountPaise;
      const budgetSummary = await releaseBudgetReservation({
        budgetId: pr.budget,
        amountPaise: releasedAmountPaise,
        session,
      });
      pr.reservedAmountPaise = 0;

      await recordAuditEvent({
        req,
        action: AUDIT_ACTIONS.BUDGET_RELEASE,
        entityType: ENTITY_TYPES.BUDGET,
        entityId: pr.budget,
        updatedState: budgetSummary,
        metadata: { purchaseRequest: pr.requestNumber, releasedAmountPaise },
        session,
      });
    }

    const now = new Date();
    pr.status = PURCHASE_REQUEST_STATUS.CANCELLED;
    pr.cancelledAt = now;
    pr.approvalHistory.push({
      actor: req.user._id,
      role: req.user.role,
      action: 'cancelled',
      comments: req.body?.reason || 'Cancelled by authorized user.',
      actedAt: now,
    });
    await pr.save({ session });

    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.CANCEL,
      entityType: ENTITY_TYPES.PURCHASE_REQUEST,
      entityId: pr._id,
      previousState: { status: previousStatus },
      updatedState: { status: pr.status, releasedAmountPaise },
      session,
    });

    return { purchaseRequest: pr, releasedAmountPaise };
  });

  return sendSuccess(res, {
    message: 'Purchase request cancelled successfully.',
    data: result,
  });
});
