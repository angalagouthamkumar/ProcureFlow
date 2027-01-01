import { coversRequest } from '../services/supplierRecommendationService.js';
import PurchaseOrder from '../models/PurchaseOrder.js';
import PurchaseRequest from '../models/PurchaseRequest.js';
import Quotation from '../models/Quotation.js';
import Supplier from '../models/Supplier.js';
import Invoice from '../models/Invoice.js';
import { ApiError, sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  AUDIT_ACTIONS,
  ENTITY_TYPES,
  INVOICE_STATUS,
  NOTIFICATION_TYPES,
  PURCHASE_ORDER_STATUS,
  PURCHASE_ORDER_STATUS_VALUES,
  PURCHASE_REQUEST_STATUS,
  QUOTATION_STATUS,
  ROLES,
  SUPPLIER_STATUS,
} from '../utils/constants.js';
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
  reconcileBudgetReservation,
  releaseBudgetReservation,
} from '../services/budgetService.js';
import {
  assertPoTransitionAllowed,
  buildPurchaseOrderItemsAndTotals,
} from '../services/purchaseOrderService.js';
import { generatePurchaseOrderPdfBuffer } from '../services/pdfService.js';
import { notifyRoles } from '../services/notificationService.js';
import { recordAuditEvent } from '../services/auditService.js';

const PO_SORT_FIELDS = [
  'orderNumber',
  'grandTotalPaise',
  'expectedDeliveryDate',
  'status',
  'createdAt',
  'updatedAt',
];

function pushStatusHistory(po, user, fromStatus, toStatus, comments = '') {
  po.statusHistory.push({
    actor: user._id,
    role: user.role,
    fromStatus,
    toStatus,
    comments,
    changedAt: new Date(),
  });
}

function visibleOrder(auth, order) {
  if (auth.role !== ROLES.SUPPLIER) return order;
  const data = order.toJSON();
  delete data.budget;
  delete data.budgetReservedAmountPaise;
  return data;
}

function canViewPurchaseOrder(auth, po) {
  if ([ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER, ROLES.FINANCE_OFFICER].includes(auth.role)) {
    return true;
  }
  if (auth.role === ROLES.MANAGER) {
    return auth.departmentId && String(po.department?._id || po.department) === auth.departmentId;
  }
  if (auth.role === ROLES.SUPPLIER) {
    return auth.supplierId && String(po.supplier?._id || po.supplier) === auth.supplierId;
  }
  return false;
}

/**
 * GET /api/v1/purchase-orders
 */
export const listPurchaseOrders = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, PO_SORT_FIELDS, { createdAt: -1 });
  const filter = {};

  if (req.user.role === ROLES.SUPPLIER) {
    if (!req.auth.supplierId) {
      return sendPaginated(res, { message: 'No linked supplier profile.', items: [], page, limit, total: 0 });
    }
    filter.supplier = req.auth.supplierId;
    // Suppliers do not see unissued internal draft/pending POs
    filter.status = {
      $nin: [PURCHASE_ORDER_STATUS.DRAFT, PURCHASE_ORDER_STATUS.PENDING],
    };
  } else if (req.user.role === ROLES.MANAGER) {
    if (!req.auth.departmentId) {
      return sendPaginated(res, { message: 'No department assigned.', items: [], page, limit, total: 0 });
    }
    filter.department = req.auth.departmentId;
  }

  if (req.query.supplier && req.user.role !== ROLES.SUPPLIER) {
    if (!isValidObjectId(String(req.query.supplier))) {
      throw ApiError.badRequest('Invalid supplier filter ID.');
    }
    filter.supplier = req.query.supplier;
  }

  if (req.query.department && req.user.role !== ROLES.MANAGER) {
    if (!isValidObjectId(String(req.query.department))) {
      throw ApiError.badRequest('Invalid department filter ID.');
    }
    filter.department = req.query.department;
  }

  if (req.query.status) {
    if (!PURCHASE_ORDER_STATUS_VALUES.includes(req.query.status)) {
      throw ApiError.badRequest('Invalid PO status filter.');
    }
    if (req.user.role === ROLES.SUPPLIER && [PURCHASE_ORDER_STATUS.DRAFT, PURCHASE_ORDER_STATUS.PENDING].includes(req.query.status)) {
      return sendPaginated(res, { message: 'Purchase orders retrieved.', items: [], page, limit, total: 0 });
    }
    filter.status = req.query.status;
  }

  const searchRegex = buildSafeRegex(req.query.search);
  if (searchRegex) {
    filter.$or = [{ orderNumber: searchRegex }, { 'supplierSnapshot.companyName': searchRegex }];
  }

  const [items, total] = await Promise.all([
    PurchaseOrder.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate([
        { path: 'supplier', select: 'companyName supplierCode email status' },
        { path: 'department', select: 'name code' },
        { path: 'purchaseRequest', select: 'requestNumber title' },
      ]),
    PurchaseOrder.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Purchase orders retrieved successfully.',
    items: items.map(item => visibleOrder(req.auth, item)),
    page,
    limit,
    total,
  });
});

/**
 * POST /api/v1/purchase-orders
 * Atomically creates a PO from an approved purchase request and optional selected quotation.
 */
export const createPurchaseOrder = asyncHandler(async (req, res) => {
  const idempotencyKey = extractIdempotencyKey(req);
  const scope = 'purchase-order:create';

  const txResult = await runInTransaction(async (session) => {
    const replayCheck = await checkIdempotency({
      key: idempotencyKey,
      scope,
      actor: req.user._id,
      payload: req.body,
      session,
    });
    if (replayCheck.replay) {
      return { status: replayCheck.status, body: replayCheck.body };
    }

    const pr = await PurchaseRequest.findById(req.body.purchaseRequest).session(session);
    if (!pr) throw ApiError.badRequest('Referenced purchase request does not exist.');
    if (pr.status !== PURCHASE_REQUEST_STATUS.APPROVED) {
      throw ApiError.conflict('Purchase orders can only be created from approved purchase requests.');
    }

    const existingActivePo = await PurchaseOrder.exists({
      purchaseRequest: pr._id,
      status: { $ne: PURCHASE_ORDER_STATUS.CANCELLED },
    }).session(session);
    if (existingActivePo) {
      throw ApiError.conflict('An active purchase order already exists for this purchase request.');
    }

    let quotation = null;
    if (req.body.selectedQuotation) {
      quotation = await Quotation.findById(req.body.selectedQuotation).session(session);
      if (!quotation) throw ApiError.badRequest('Referenced quotation does not exist.');
      if (String(quotation.purchaseRequest) !== String(pr._id)) {
        throw ApiError.badRequest('Selected quotation does not belong to this purchase request.');
      }
      if (quotation.status !== QUOTATION_STATUS.SELECTED) {
        throw ApiError.conflict('Only a selected quotation can be converted into a purchase order.');
      }
      if (new Date(quotation.validUntil) < new Date()) {
        throw ApiError.conflict('Selected quotation has expired.');
      }
      if (quotation.currency !== pr.currency) {
        throw ApiError.conflict('Quotation currency does not match purchase request currency.');
      }
    }

    const supplierId = quotation ? quotation.supplier : req.body.supplier;
    if (!supplierId) {
      throw ApiError.badRequest('A supplier or selected quotation is required.');
    }
    const supplier = await Supplier.findById(supplierId).session(session);
    if (!supplier || supplier.status !== SUPPLIER_STATUS.ACTIVE) {
      throw ApiError.badRequest('Referenced supplier does not exist or is not active.');
    }

    const rawItems = quotation ? quotation.items : req.body.items;
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      throw ApiError.badRequest('At least one line item is required.');
    }

    if (!coversRequest(pr, rawItems)) throw ApiError.conflict('Order items must match approved request quantities.');

    const shippingChargesPaise = quotation
      ? quotation.shippingChargesPaise || 0
      : req.body.shippingChargesPaise || 0;

    const computed = await buildPurchaseOrderItemsAndTotals({
      rawItems,
      shippingChargesPaise,
      isInterState: Boolean(req.body.isInterState),
      session,
    });

    const orderNumber = await generateUniqueIdentifier({
      prefix: 'PO',
      Model: PurchaseOrder,
      field: 'orderNumber',
    });

    const [po] = await PurchaseOrder.create(
      [
        {
          orderNumber,
          purchaseRequest: pr._id,
          selectedQuotation: quotation ? quotation._id : null,
          supplier: supplier._id,
          supplierSnapshot: {
            companyName: supplier.companyName,
            supplierCode: supplier.supplierCode,
            gstin: supplier.gstin || '',
            email: supplier.email,
          },
          department: pr.department,
          ...computed,
          currency: pr.currency,
          deliveryAddressSnapshot: req.body.deliveryAddressSnapshot,
          billingAddressSnapshot: req.body.billingAddressSnapshot,
          expectedDeliveryDate: new Date(req.body.expectedDeliveryDate),
          paymentTerms: req.body.paymentTerms || quotation?.paymentTerms || supplier.paymentTerms || 'net_30',
          notes: req.body.notes || '',
          status: PURCHASE_ORDER_STATUS.DRAFT,
          budget: pr.budget || null,
          budgetReservedAmountPaise: 0,
          createdBy: req.user._id,
          statusHistory: [
            {
              actor: req.user._id,
              role: req.user.role,
              fromStatus: null,
              toStatus: PURCHASE_ORDER_STATUS.DRAFT,
              comments: 'Purchase order created.',
              changedAt: new Date(),
            },
          ],
        },
      ],
      { session }
    );

    // Mark PR as ordered and transfer existing reservation responsibility without double-reserving
    const transferredReservation = pr.reservedAmountPaise || 0;
    pr.status = PURCHASE_REQUEST_STATUS.ORDERED;
    pr.orderedAt = new Date();
    pr.reservedAmountPaise = 0;
    pr.approvalHistory.push({
      actor: req.user._id,
      role: req.user.role,
      action: 'ordered',
      comments: `Converted to purchase order ${po.orderNumber}.`,
      actedAt: pr.orderedAt,
    });
    await pr.save({ session });

    if (transferredReservation > 0) {
      po.budgetReservedAmountPaise = transferredReservation;
      await po.save({ session });
    }

    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.CREATE,
      entityType: ENTITY_TYPES.PURCHASE_ORDER,
      entityId: po._id,
      updatedState: {
        orderNumber: po.orderNumber,
        supplier: po.supplier,
        purchaseRequest: po.purchaseRequest,
        grandTotalPaise: po.grandTotalPaise,
        budgetReservedAmountPaise: po.budgetReservedAmountPaise,
        status: po.status,
      },
      session,
    });

    const responseBody = {
      success: true,
      message: 'Purchase order created successfully.',
      data: po,
    };

    if (idempotencyKey) {
      await saveIdempotencyResult({
        key: idempotencyKey,
        scope,
        actor: req.user._id,
        requestHash: replayCheck.requestHash,
        responseStatus: 201,
        responseBody,
        session,
      });
    }

    return { status: 201, body: responseBody };
  });

  return res.status(txResult.status).json(txResult.body);
});

/**
 * GET /api/v1/purchase-orders/:id
 */
export const getPurchaseOrderById = asyncHandler(async (req, res) => {
  const po = await PurchaseOrder.findById(req.params.id).populate([
    { path: 'supplier', select: 'companyName supplierCode email phone gstin rating status' },
    { path: 'department', select: 'name code' },
    { path: 'purchaseRequest', select: 'requestNumber title status' },
    { path: 'selectedQuotation', select: 'quotationNumber totalAmountPaise validUntil' },
    ...(req.auth.role === ROLES.SUPPLIER ? [] : [
      { path: 'budget', select: 'name fiscalPeriod currency allocatedAmountPaise committedAmountPaise spentAmountPaise' },
    ]),
    { path: 'createdBy', select: 'name email role' },
    { path: 'approvedBy', select: 'name email role' },
  ]);

  if (!po) throw ApiError.notFound('Purchase order not found.');
  if (!canViewPurchaseOrder(req.auth, po)) {
    throw ApiError.forbidden('You do not have permission to view this purchase order.');
  }
  if (
    req.user.role === ROLES.SUPPLIER &&
    [PURCHASE_ORDER_STATUS.DRAFT, PURCHASE_ORDER_STATUS.PENDING].includes(po.status)
  ) {
    throw ApiError.forbidden('Draft purchase orders are not visible to suppliers.');
  }

  return sendSuccess(res, {
    message: 'Purchase order retrieved successfully.',
    data: visibleOrder(req.auth, po),
  });
});

/**
 * PATCH /api/v1/purchase-orders/:id
 * Only draft POs can be edited; status changes are forbidden on PATCH.
 */
export const updatePurchaseOrder = asyncHandler(async (req, res) => {
  const po = await PurchaseOrder.findById(req.params.id);
  if (!po) throw ApiError.notFound('Purchase order not found.');

  if (po.status !== PURCHASE_ORDER_STATUS.DRAFT) {
    throw ApiError.conflict('Only draft purchase orders can be modified.');
  }

  if (req.body.items || req.body.shippingChargesPaise !== undefined) {
    if (po.selectedQuotation) throw ApiError.conflict('Selected quotation prices and freight are fixed.');
    const request = await PurchaseRequest.findById(po.purchaseRequest);
    if (req.body.items && (!request || !coversRequest(request, req.body.items))) {
      throw ApiError.conflict('Order items must match approved request quantities.');
    }
    const computed = await buildPurchaseOrderItemsAndTotals({
      rawItems: req.body.items || po.items,
      shippingChargesPaise:
        req.body.shippingChargesPaise !== undefined
          ? req.body.shippingChargesPaise
          : po.shippingChargesPaise || 0,
    });
    Object.assign(po, computed);
  }

  if (req.body.deliveryAddressSnapshot) po.deliveryAddressSnapshot = req.body.deliveryAddressSnapshot;
  if (req.body.billingAddressSnapshot) po.billingAddressSnapshot = req.body.billingAddressSnapshot;
  if (req.body.expectedDeliveryDate) po.expectedDeliveryDate = new Date(req.body.expectedDeliveryDate);
  if (req.body.paymentTerms) po.paymentTerms = req.body.paymentTerms;
  if (req.body.notes !== undefined) po.notes = req.body.notes || '';

  await po.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: ENTITY_TYPES.PURCHASE_ORDER,
    entityId: po._id,
    updatedState: { grandTotalPaise: po.grandTotalPaise, expectedDeliveryDate: po.expectedDeliveryDate },
  });

  return sendSuccess(res, {
    message: 'Purchase order updated successfully.',
    data: po,
  });
});

/**
 * POST /api/v1/purchase-orders/:id/submit
 */
export const submitPurchaseOrder = asyncHandler(async (req, res) => {
  const po = await PurchaseOrder.findById(req.params.id);
  if (!po) throw ApiError.notFound('Purchase order not found.');
  assertPoTransitionAllowed(po.status, PURCHASE_ORDER_STATUS.PENDING);

  const prev = po.status;
  po.status = PURCHASE_ORDER_STATUS.PENDING;
  pushStatusHistory(po, req.user, prev, po.status, req.body?.comments || 'Submitted for PO approval.');
  await po.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.SUBMIT,
    entityType: ENTITY_TYPES.PURCHASE_ORDER,
    entityId: po._id,
    previousState: { status: prev },
    updatedState: { status: po.status },
  });

  return sendSuccess(res, { message: 'Purchase order submitted for approval.', data: po });
});

/**
 * POST /api/v1/purchase-orders/:id/approve
 * Atomically reconciles existing PR budget reservation to actual PO grandTotalPaise.
 */
export const approvePurchaseOrder = asyncHandler(async (req, res) => {
  const result = await runInTransaction(async (session) => {
    const po = await PurchaseOrder.findById(req.params.id).session(session);
    if (!po) throw ApiError.notFound('Purchase order not found.');

    assertPoTransitionAllowed(po.status, PURCHASE_ORDER_STATUS.APPROVED);

    let budgetSummary = null;
    if (po.budget) {
      budgetSummary = await reconcileBudgetReservation({
        budgetId: po.budget,
        previousReservedPaise: po.budgetReservedAmountPaise || 0,
        targetReservedPaise: po.grandTotalPaise,
        session,
      });
      po.budgetReservedAmountPaise = po.grandTotalPaise;
    }

    const prev = po.status;
    po.status = PURCHASE_ORDER_STATUS.APPROVED;
    po.approvedBy = req.user._id;
    po.approvedAt = new Date();
    pushStatusHistory(po, req.user, prev, po.status, req.body?.comments || 'Purchase order approved.');
    po.approvalHistory.push({
      actor: req.user._id,
      role: req.user.role,
      fromStatus: prev,
      toStatus: po.status,
      comments: req.body?.comments || '',
      changedAt: po.approvedAt,
    });
    await po.save({ session });

    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.APPROVE,
      entityType: ENTITY_TYPES.PURCHASE_ORDER,
      entityId: po._id,
      previousState: { status: prev },
      updatedState: {
        status: po.status,
        grandTotalPaise: po.grandTotalPaise,
        budgetReservedAmountPaise: po.budgetReservedAmountPaise,
      },
      metadata: { budgetDeltaPaise: budgetSummary?.deltaPaise ?? 0 },
      session,
    });

    return { purchaseOrder: po, budget: budgetSummary };
  });

  return sendSuccess(res, {
    message: 'Purchase order approved and budget commitment reconciled.',
    data: result,
  });
});

/**
 * POST /api/v1/purchase-orders/:id/send
 */
export const sendPurchaseOrder = asyncHandler(async (req, res) => {
  const result = await runInTransaction(async (session) => {
    const po = await PurchaseOrder.findById(req.params.id).session(session);
    if (!po) throw ApiError.notFound('Purchase order not found.');
    assertPoTransitionAllowed(po.status, PURCHASE_ORDER_STATUS.SENT);

    const prev = po.status;
    po.status = PURCHASE_ORDER_STATUS.SENT;
    po.sentAt = new Date();
    pushStatusHistory(po, req.user, prev, po.status, req.body?.comments || 'Issued to supplier.');
    await po.save({ session });

    // Increment supplier totalOrders atomically once when issued
    await Supplier.findByIdAndUpdate(
      po.supplier,
      { $inc: { totalOrders: 1 } },
      { session }
    );

    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.SEND,
      entityType: ENTITY_TYPES.PURCHASE_ORDER,
      entityId: po._id,
      previousState: { status: prev },
      updatedState: { status: po.status },
      session,
    });

    await notifyRoles({
      roles: [ROLES.SUPPLIER],
      supplierId: po.supplier,
      title: `New purchase order: ${po.orderNumber}`,
      message: `Purchase order ${po.orderNumber} has been issued and is awaiting your confirmation.`,
      type: NOTIFICATION_TYPES.ORDER_UPDATE,
      relatedEntityType: ENTITY_TYPES.PURCHASE_ORDER,
      relatedEntityId: po._id,
      session,
    });

    return po;
  });

  return sendSuccess(res, { message: 'Purchase order sent to supplier.', data: result });
});

/**
 * POST /api/v1/purchase-orders/:id/confirm
 * Assigned supplier confirms receipt and acceptance of the PO.
 */
export const confirmPurchaseOrder = asyncHandler(async (req, res) => {
  const po = await PurchaseOrder.findById(req.params.id);
  if (!po) throw ApiError.notFound('Purchase order not found.');

  if (req.user.role === ROLES.SUPPLIER && String(po.supplier) !== req.auth.supplierId) {
    throw ApiError.forbidden('Suppliers can only confirm their own assigned purchase orders.');
  }

  assertPoTransitionAllowed(po.status, PURCHASE_ORDER_STATUS.CONFIRMED);

  const prev = po.status;
  po.status = PURCHASE_ORDER_STATUS.CONFIRMED;
  po.confirmedAt = new Date();
  pushStatusHistory(po, req.user, prev, po.status, req.body?.comments || 'Order confirmed by supplier.');
  await po.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.CONFIRM,
    entityType: ENTITY_TYPES.PURCHASE_ORDER,
    entityId: po._id,
    previousState: { status: prev },
    updatedState: { status: po.status },
  });

  await notifyRoles({
    roles: [ROLES.PROCUREMENT_OFFICER, ROLES.ADMIN],
    title: `PO confirmed: ${po.orderNumber}`,
    message: `${po.supplierSnapshot?.companyName || 'Supplier'} confirmed ${po.orderNumber}.`,
    type: NOTIFICATION_TYPES.ORDER_UPDATE,
    relatedEntityType: ENTITY_TYPES.PURCHASE_ORDER,
    relatedEntityId: po._id,
  });

  return sendSuccess(res, { message: 'Purchase order confirmed.', data: visibleOrder(req.auth, po) });
});

/**
 * POST /api/v1/purchase-orders/:id/ship
 * Assigned supplier updates shipment metadata. Does NOT update deliveredQuantity or inventory.
 */
export const shipPurchaseOrder = asyncHandler(async (req, res) => {
  const po = await PurchaseOrder.findById(req.params.id);
  if (!po) throw ApiError.notFound('Purchase order not found.');

  if (req.user.role === ROLES.SUPPLIER && String(po.supplier) !== req.auth.supplierId) {
    throw ApiError.forbidden('Suppliers can only ship their own assigned purchase orders.');
  }

  assertPoTransitionAllowed(po.status, PURCHASE_ORDER_STATUS.SHIPPED);

  const prev = po.status;
  po.status = PURCHASE_ORDER_STATUS.SHIPPED;
  po.shipmentDetails = {
    carrier: req.body.carrier.trim(),
    trackingNumber: req.body.trackingNumber.trim(),
    shippedAt: new Date(),
    estimatedArrivalDate: req.body.estimatedArrivalDate ? new Date(req.body.estimatedArrivalDate) : null,
    notes: req.body.notes || '',
  };
  pushStatusHistory(
    po,
    req.user,
    prev,
    po.status,
    `Shipped via ${po.shipmentDetails.carrier} (Tracking: ${po.shipmentDetails.trackingNumber}).`
  );
  await po.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.SHIP,
    entityType: ENTITY_TYPES.PURCHASE_ORDER,
    entityId: po._id,
    previousState: { status: prev },
    updatedState: { status: po.status, shipmentDetails: po.shipmentDetails },
  });

  await notifyRoles({
    roles: [ROLES.PROCUREMENT_OFFICER, ROLES.ADMIN],
    title: `PO shipped: ${po.orderNumber}`,
    message: `${po.orderNumber} shipped via ${po.shipmentDetails.carrier} (${po.shipmentDetails.trackingNumber}).`,
    type: NOTIFICATION_TYPES.DELIVERY_UPDATE,
    relatedEntityType: ENTITY_TYPES.PURCHASE_ORDER,
    relatedEntityId: po._id,
  });

  return sendSuccess(res, { message: 'Shipment details recorded.', data: visibleOrder(req.auth, po) });
});

/**
 * POST /api/v1/purchase-orders/:id/cancel
 * Releases unused budget commitment atomically.
 */
export const cancelPurchaseOrder = asyncHandler(async (req, res) => {
  const result = await runInTransaction(async (session) => {
    const po = await PurchaseOrder.findById(req.params.id).session(session);
    if (!po) throw ApiError.notFound('Purchase order not found.');

    assertPoTransitionAllowed(po.status, PURCHASE_ORDER_STATUS.CANCELLED);
    const activeInvoice = await Invoice.exists({
      purchaseOrder: po._id,
      status: { $nin: [INVOICE_STATUS.REJECTED, INVOICE_STATUS.CANCELLED] },
    }).session(session);
    if (activeInvoice) throw ApiError.conflict('Resolve linked invoices before cancelling the order.');

    let releasedAmountPaise = 0;
    if (po.budget && po.budgetReservedAmountPaise > 0) {
      releasedAmountPaise = po.budgetReservedAmountPaise;
      const budgetSummary = await releaseBudgetReservation({
        budgetId: po.budget,
        amountPaise: releasedAmountPaise,
        session,
      });
      po.budgetReservedAmountPaise = 0;

      await recordAuditEvent({
        req,
        action: AUDIT_ACTIONS.BUDGET_RELEASE,
        entityType: ENTITY_TYPES.BUDGET,
        entityId: po.budget,
        updatedState: budgetSummary,
        metadata: { purchaseOrder: po.orderNumber, releasedAmountPaise },
        session,
      });
    }

    const prev = po.status;
    po.status = PURCHASE_ORDER_STATUS.CANCELLED;
    po.cancelledAt = new Date();
    pushStatusHistory(po, req.user, prev, po.status, req.body?.reason || 'Order cancelled.');
    await po.save({ session });

    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.CANCEL,
      entityType: ENTITY_TYPES.PURCHASE_ORDER,
      entityId: po._id,
      previousState: { status: prev },
      updatedState: { status: po.status, releasedAmountPaise },
      session,
    });

    return { purchaseOrder: po, releasedAmountPaise };
  });

  return sendSuccess(res, { message: 'Purchase order cancelled.', data: result });
});

/**
 * POST /api/v1/purchase-orders/:id/complete
 * Requires delivered status (or partially_delivered with explicit exceptionReason)
 * and all active linked invoices settled.
 */
export const completePurchaseOrder = asyncHandler(async (req, res) => {
  const result = await runInTransaction(async (session) => {
    const po = await PurchaseOrder.findById(req.params.id).session(session);
    if (!po) throw ApiError.notFound('Purchase order not found.');

    assertPoTransitionAllowed(po.status, PURCHASE_ORDER_STATUS.COMPLETED);

    if (po.status === PURCHASE_ORDER_STATUS.PARTIALLY_DELIVERED) {
      const reason = req.body?.exceptionReason?.trim();
      if (!reason) {
        throw ApiError.conflict(
          'Completing a partially delivered purchase order requires a documented exceptionReason.'
        );
      }
      po.exceptionApprovedReason = reason;
    }

    const openInvoicesCount = await Invoice.countDocuments({
      purchaseOrder: po._id,
      status: { $nin: [INVOICE_STATUS.PAID, INVOICE_STATUS.REJECTED, INVOICE_STATUS.CANCELLED] },
    }).session(session);

    if (openInvoicesCount > 0) {
      throw ApiError.conflict(
        `Cannot complete purchase order while ${openInvoicesCount} linked invoice(s) remain unpaid or unresolved.`
      );
    }

    // Release any remaining unused reservation upon closure
    let releasedAmountPaise = 0;
    if (po.budget && po.budgetReservedAmountPaise > 0) {
      releasedAmountPaise = po.budgetReservedAmountPaise;
      await releaseBudgetReservation({
        budgetId: po.budget,
        amountPaise: releasedAmountPaise,
        session,
      });
      po.budgetReservedAmountPaise = 0;
    }

    const prev = po.status;
    po.status = PURCHASE_ORDER_STATUS.COMPLETED;
    po.completedAt = new Date();
    pushStatusHistory(
      po,
      req.user,
      prev,
      po.status,
      req.body?.comments || po.exceptionApprovedReason || 'Purchase order completed.'
    );
    await po.save({ session });

    // Update actual supplier performance metrics
    const wasDelayed =
      po.deliveredAt && po.expectedDeliveryDate
        ? new Date(po.deliveredAt) > new Date(po.expectedDeliveryDate)
        : false;
    await Supplier.findByIdAndUpdate(
      po.supplier,
      {
        $inc: {
          completedOrders: 1,
          ...(wasDelayed ? { delayedOrders: 1 } : {}),
        },
      },
      { session }
    );

    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.COMPLETE,
      entityType: ENTITY_TYPES.PURCHASE_ORDER,
      entityId: po._id,
      previousState: { status: prev },
      updatedState: { status: po.status, wasDelayed, releasedAmountPaise },
      session,
    });

    return po;
  });

  return sendSuccess(res, { message: 'Purchase order completed successfully.', data: result });
});

/**
 * GET /api/v1/purchase-orders/:id/pdf
 * Generates downloadable PDF from historical PO snapshots.
 */
export const downloadPurchaseOrderPdf = asyncHandler(async (req, res) => {
  const po = await PurchaseOrder.findById(req.params.id).populate([
    { path: 'supplier', select: 'companyName supplierCode email' },
    { path: 'approvedBy', select: 'name role' },
  ]);

  if (!po) throw ApiError.notFound('Purchase order not found.');
  if (!canViewPurchaseOrder(req.auth, po)) {
    throw ApiError.forbidden('You do not have permission to download this purchase order.');
  }
  if (
    req.user.role === ROLES.SUPPLIER &&
    [PURCHASE_ORDER_STATUS.DRAFT, PURCHASE_ORDER_STATUS.PENDING].includes(po.status)
  ) {
    throw ApiError.forbidden('Draft purchase orders are not accessible to suppliers.');
  }

  const pdfBuffer = await generatePurchaseOrderPdfBuffer(po);
  const safeFilename = `${String(po.orderNumber).replace(/[^A-Z0-9_-]/gi, '')}.pdf`;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
  res.setHeader('Content-Length', String(pdfBuffer.length));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.end(pdfBuffer);
});
