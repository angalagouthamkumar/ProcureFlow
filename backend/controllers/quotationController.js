import fs from 'node:fs';
import Quotation from '../models/Quotation.js';
import PurchaseRequest from '../models/PurchaseRequest.js';
import Supplier from '../models/Supplier.js';
import { ApiError, sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  AUDIT_ACTIONS,
  ENTITY_TYPES,
  NOTIFICATION_TYPES,
  PURCHASE_REQUEST_STATUS,
  QUOTATION_STATUS,
  QUOTATION_STATUS_VALUES,
  ROLES,
  SUPPLIER_STATUS,
} from '../utils/constants.js';
import { calculateDocumentTotals } from '../utils/calculateTotals.js';
import { generateUniqueIdentifier } from '../utils/generateOrderNumber.js';
import {
  buildSafeRegex,
  isValidObjectId,
  parsePagination,
  parseSort,
} from '../utils/queryHelpers.js';
import { runInTransaction } from '../utils/transaction.js';
import { coversRequest, rankQuotations } from '../services/supplierRecommendationService.js';
import { notifyRoles } from '../services/notificationService.js';
import { recordAuditEvent } from '../services/auditService.js';
import { removeUploadedFileSafe, resolvePrivateUploadPath } from '../middleware/uploadMiddleware.js';

const QUOTATION_SORT_FIELDS = [
  'quotationNumber',
  'totalAmountPaise',
  'estimatedDeliveryDays',
  'validUntil',
  'status',
  'createdAt',
];

function computeQuotationItemsAndTotals(rawItems, shippingChargesPaise = 0) {
  const computed = calculateDocumentTotals({
    items: rawItems.map((i) => ({
      quantity: i.quantity,
      unitPricePaise: i.unitPricePaise,
      discountPaise: i.discountPaise || 0,
      gstRatePercent: i.gstRate || 0,
    })),
    shippingChargesPaise,
  });

  const normalizedItems = rawItems.map((raw, idx) => ({
    product: raw.product || null,
    description: raw.description.trim(),
    unitOfMeasurement: raw.unitOfMeasurement || 'unit',
    quantity: raw.quantity,
    unitPricePaise: raw.unitPricePaise,
    discountPaise: computed.items[idx].discountPaise,
    gstRate: raw.gstRate || 0,
    taxAmountPaise: computed.items[idx].taxAmountPaise,
    lineTotalPaise: computed.items[idx].lineTotalPaise,
  }));

  return {
    items: normalizedItems,
    subtotalPaise: computed.subtotalPaise,
    discountTotalPaise: computed.discountTotalPaise,
    taxTotalPaise: computed.taxTotalPaise,
    shippingChargesPaise: computed.shippingChargesPaise,
    totalAmountPaise: computed.grandTotalPaise,
  };
}

/**
 * GET /api/v1/quotations
 */
export const listQuotations = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, QUOTATION_SORT_FIELDS, { createdAt: -1 });
  const filter = {};

  if (req.user.role === ROLES.SUPPLIER) {
    if (!req.auth.supplierId) {
      return sendPaginated(res, { message: 'No linked supplier profile.', items: [], page, limit, total: 0 });
    }
    filter.supplier = req.auth.supplierId;
  } else if (req.query.supplier) {
    if (!isValidObjectId(String(req.query.supplier))) {
      throw ApiError.badRequest('Invalid supplier filter ID.');
    }
    filter.supplier = req.query.supplier;
  }

  if (req.query.purchaseRequest) {
    if (!isValidObjectId(String(req.query.purchaseRequest))) {
      throw ApiError.badRequest('Invalid purchaseRequest filter ID.');
    }
    filter.purchaseRequest = req.query.purchaseRequest;
  }

  if (req.auth.role === ROLES.MANAGER) {
    if (!req.auth.departmentId) throw ApiError.forbidden('Department assignment required.');
    const scope = { department: req.auth.departmentId };
    if (filter.purchaseRequest) scope._id = filter.purchaseRequest;
    filter.purchaseRequest = { $in: await PurchaseRequest.distinct('_id', scope) };
  }

  if (req.query.status) {
    if (!QUOTATION_STATUS_VALUES.includes(req.query.status)) {
      throw ApiError.badRequest('Invalid quotation status filter.');
    }
    filter.status = req.query.status;
  }

  const searchRegex = buildSafeRegex(req.query.search);
  if (searchRegex) {
    filter.quotationNumber = searchRegex;
  }

  const [items, total] = await Promise.all([
    Quotation.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate([
        { path: 'supplier', select: 'companyName supplierCode rating status' },
        { path: 'purchaseRequest', select: 'requestNumber title status currency department' },
      ]),
    Quotation.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Quotations retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * POST /api/v1/quotations
 */
export const createQuotation = asyncHandler(async (req, res) => {
  try {
    // Serialize child creation with competing writes and closure of the parent.
    const quotation = await runInTransaction(async (session) => {
      const purchaseRequest = await PurchaseRequest.findByIdAndUpdate(req.body.purchaseRequest, { $inc: { __v: 1 } }, { session, returnDocument: "after" });
      if (!purchaseRequest) {
        throw ApiError.badRequest('Referenced purchase request does not exist.');
      }
      if (purchaseRequest.status !== PURCHASE_REQUEST_STATUS.APPROVED) {
        throw ApiError.conflict('Quotations can only be created against approved purchase requests.');
      }

      const supplierId =
        req.user.role === ROLES.SUPPLIER ? req.auth.supplierId : req.body.supplier;
      if (!supplierId) {
        throw ApiError.badRequest('A valid supplier reference is required.');
      }
      if (
        req.user.role === ROLES.SUPPLIER &&
        req.body.supplier &&
        String(req.body.supplier) !== req.auth.supplierId
      ) {
        throw ApiError.forbidden('Suppliers can only create quotations for their own profile.');
      }

      const supplier = await Supplier.findById(supplierId);
      if (!supplier || supplier.status !== SUPPLIER_STATUS.ACTIVE) {
        throw ApiError.badRequest('Referenced supplier does not exist or is not active.');
      }

      const validUntil = new Date(req.body.validUntil);
      if (validUntil <= new Date()) {
        throw ApiError.badRequest('Quotation validity date must be in the future.');
      }

      // Prevent duplicate active quotations from same supplier for same PR
      const existingActive = await Quotation.exists({
        purchaseRequest: purchaseRequest._id,
        supplier: supplier._id,
        status: {
          $in: [
            QUOTATION_STATUS.DRAFT,
            QUOTATION_STATUS.SUBMITTED,
            QUOTATION_STATUS.UNDER_REVIEW,
            QUOTATION_STATUS.SHORTLISTED,
            QUOTATION_STATUS.SELECTED,
          ],
        },
      }).session(session);
      if (existingActive) {
        throw ApiError.conflict('An active quotation from this supplier already exists for this purchase request.');
      }

      const currency = (req.body.currency || purchaseRequest.currency || 'INR').toUpperCase();
      const totals = computeQuotationItemsAndTotals(req.body.items, req.body.shippingChargesPaise || 0);

      const quotationNumber = await generateUniqueIdentifier({
        prefix: 'QTN',
        Model: Quotation,
        field: 'quotationNumber',
      });

      const isSupplierActor = req.user.role === ROLES.SUPPLIER;
      const [quotation] = await Quotation.create([{
        quotationNumber,
        supplier: supplier._id,
        purchaseRequest: purchaseRequest._id,
        ...totals,
        currency,
        deliveryTerms: req.body.deliveryTerms || '',
        estimatedDeliveryDays: req.body.estimatedDeliveryDays,
        paymentTerms: req.body.paymentTerms || supplier.paymentTerms || 'net_30',
        validUntil,
        documentPath: req.uploadedRelativePath || null,
        notes: req.body.notes || '',
        status: isSupplierActor ? QUOTATION_STATUS.DRAFT : QUOTATION_STATUS.SUBMITTED,
        submittedAt: isSupplierActor ? null : new Date(),
        createdBy: req.user._id,
      }], { session });

      await recordAuditEvent({
        session,
        req,
        action: AUDIT_ACTIONS.CREATE,
        entityType: ENTITY_TYPES.QUOTATION,
        entityId: quotation._id,
        updatedState: {
          quotationNumber: quotation.quotationNumber,
          supplier: quotation.supplier,
          purchaseRequest: quotation.purchaseRequest,
          totalAmountPaise: quotation.totalAmountPaise,
          currency: quotation.currency,
          status: quotation.status,
        },
      });

      if (!isSupplierActor) {
        await notifyRoles({
          session,
          roles: [ROLES.PROCUREMENT_OFFICER],
          excludeUserIds: [req.user._id],
          title: `New quotation: ${quotation.quotationNumber}`,
          message: `${supplier.companyName} quoted ${quotation.totalAmountPaise} paise for ${purchaseRequest.requestNumber}.`,
          type: NOTIFICATION_TYPES.ORDER_UPDATE,
          relatedEntityType: ENTITY_TYPES.QUOTATION,
          relatedEntityId: quotation._id,
        });
      }
      return quotation;
    });
    req.uploadCommitted = true;
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Quotation created successfully.',
      data: quotation,
    });
  } catch (err) {
    if (!req.uploadCommitted && req.uploadedRelativePath) removeUploadedFileSafe(req.uploadedRelativePath);
    throw err;
  }
});

/**
 * GET /api/v1/quotations/:id
 */
function requireManagerDepartment(auth, request) {
  if (auth.role === ROLES.MANAGER &&
      (!auth.departmentId || String(request?.department) !== auth.departmentId)) {
    throw ApiError.forbidden('Quotation outside your department.');
  }
}

export const getQuotationById = asyncHandler(async (req, res) => {
  const quotation = await Quotation.findById(req.params.id).populate([
    { path: 'supplier', select: 'companyName supplierCode email rating status totalOrders completedOrders delayedOrders' },
    { path: 'purchaseRequest', select: req.auth.role === ROLES.SUPPLIER
      ? 'requestNumber title status currency items.product items.description items.quantity'
      : 'requestNumber title status department currency items' },
  ]);

  if (!quotation) throw ApiError.notFound('Quotation not found.');
  requireManagerDepartment(req.auth, quotation.purchaseRequest);

  if (
    req.user.role === ROLES.SUPPLIER &&
    String(quotation.supplier?._id || quotation.supplier) !== req.auth.supplierId
  ) {
    throw ApiError.forbidden('Suppliers can only view their own quotations.');
  }

  return sendSuccess(res, {
    message: 'Quotation retrieved successfully.',
    data: quotation,
  });
});

/**
 * GET /api/v1/quotations/:id/document
 * Authorized download of private quotation PDF.
 */
export const downloadQuotationDocument = asyncHandler(async (req, res) => {
  const quotation = await Quotation.findById(req.params.id).select('quotationNumber supplier documentPath purchaseRequest');
  if (req.auth.role === ROLES.MANAGER && quotation) {
    requireManagerDepartment(req.auth, await PurchaseRequest.findById(quotation.purchaseRequest).select('department'));
  }
  if (!quotation) throw ApiError.notFound('Quotation not found.');

  if (
    req.user.role === ROLES.SUPPLIER &&
    String(quotation.supplier) !== req.auth.supplierId
  ) {
    throw ApiError.forbidden('You do not have permission to access this quotation document.');
  }

  const filePath = resolvePrivateUploadPath(quotation.documentPath);
  if (!fs.existsSync(filePath)) {
    throw ApiError.notFound('Quotation document file not found.');
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${quotation.quotationNumber}.pdf"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return fs.createReadStream(filePath).pipe(res);
});

/**
 * PATCH /api/v1/quotations/:id
 */
export const updateQuotation = asyncHandler(async (req, res) => {
  const quotation = await Quotation.findById(req.params.id);
  if (!quotation) throw ApiError.notFound('Quotation not found.');

  if (req.user.role === ROLES.SUPPLIER) {
    if (String(quotation.supplier) !== req.auth.supplierId) {
      throw ApiError.forbidden('Suppliers can only modify their own quotations.');
    }
    if (quotation.status !== QUOTATION_STATUS.DRAFT) {
      throw ApiError.conflict('Suppliers can only modify draft quotations.');
    }
  } else if (![ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER].includes(req.user.role)) {
    throw ApiError.forbidden('You do not have permission to modify this quotation.');
  } else if ([QUOTATION_STATUS.SELECTED, QUOTATION_STATUS.REJECTED, QUOTATION_STATUS.WITHDRAWN].includes(quotation.status)) {
    throw ApiError.conflict(`Quotations in status "${quotation.status}" cannot be modified.`);
  }

  const previousTotal = quotation.totalAmountPaise;
  if (req.body.items !== undefined || req.body.shippingChargesPaise !== undefined) {
    const itemsToUse = req.body.items || quotation.items;
    const shippingToUse =
      req.body.shippingChargesPaise !== undefined
        ? req.body.shippingChargesPaise
        : quotation.shippingChargesPaise || 0;
    const totals = computeQuotationItemsAndTotals(itemsToUse, shippingToUse);
    Object.assign(quotation, totals);
  }

  if (req.body.deliveryTerms !== undefined) quotation.deliveryTerms = req.body.deliveryTerms || '';
  if (req.body.estimatedDeliveryDays !== undefined) {
    quotation.estimatedDeliveryDays = req.body.estimatedDeliveryDays;
  }
  if (req.body.paymentTerms !== undefined) quotation.paymentTerms = req.body.paymentTerms;
  if (req.body.validUntil !== undefined) {
    const nextValid = new Date(req.body.validUntil);
    if (nextValid <= new Date()) {
      throw ApiError.badRequest('Quotation validity date must be in the future.');
    }
    quotation.validUntil = nextValid;
  }
  if (req.body.notes !== undefined) quotation.notes = req.body.notes || '';
  const oldPath = quotation.documentPath;
  if (req.uploadedRelativePath) quotation.documentPath = req.uploadedRelativePath;

  await quotation.save();
  if (req.uploadedRelativePath) {
    req.uploadCommitted = true;
    if (oldPath) removeUploadedFileSafe(oldPath);
  }

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: ENTITY_TYPES.QUOTATION,
    entityId: quotation._id,
    previousState: { totalAmountPaise: previousTotal },
    updatedState: { totalAmountPaise: quotation.totalAmountPaise },
  });

  return sendSuccess(res, {
    message: 'Quotation updated successfully.',
    data: quotation,
  });
});

/**
 * POST /api/v1/quotations/:id/submit
 */
export const submitQuotation = asyncHandler(async (req, res) => {
  const quotation = await Quotation.findById(req.params.id).populate('supplier', 'companyName status');
  if (!quotation) throw ApiError.notFound('Quotation not found.');

  if (
    req.user.role === ROLES.SUPPLIER &&
    String(quotation.supplier?._id || quotation.supplier) !== req.auth.supplierId
  ) {
    throw ApiError.forbidden('Suppliers can only submit their own quotations.');
  }

  if (quotation.status !== QUOTATION_STATUS.DRAFT) {
    throw ApiError.conflict(`Only draft quotations can be submitted (current: "${quotation.status}").`);
  }
  if (quotation.supplier?.status !== SUPPLIER_STATUS.ACTIVE) {
    throw ApiError.conflict('Inactive or suspended suppliers cannot submit quotations.');
  }
  if (new Date(quotation.validUntil) <= new Date()) {
    throw ApiError.conflict('Cannot submit an expired quotation.');
  }

  quotation.status = QUOTATION_STATUS.SUBMITTED;
  quotation.submittedAt = new Date();
  await quotation.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.SUBMIT,
    entityType: ENTITY_TYPES.QUOTATION,
    entityId: quotation._id,
    previousState: { status: QUOTATION_STATUS.DRAFT },
    updatedState: { status: quotation.status },
  });

  await notifyRoles({
    roles: [ROLES.PROCUREMENT_OFFICER, ROLES.ADMIN],
    title: `Quotation submitted: ${quotation.quotationNumber}`,
    message: `${quotation.supplier?.companyName || 'Supplier'} submitted quotation ${quotation.quotationNumber}.`,
    type: NOTIFICATION_TYPES.ORDER_UPDATE,
    relatedEntityType: ENTITY_TYPES.QUOTATION,
    relatedEntityId: quotation._id,
  });

  return sendSuccess(res, {
    message: 'Quotation submitted successfully.',
    data: quotation,
  });
});

/**
 * POST /api/v1/quotations/:id/select
 * Atomically selects one quotation and marks competing open quotes as rejected.
 */
export const selectQuotation = asyncHandler(async (req, res) => {
  const result = await runInTransaction(async (session) => {
    const quotation = await Quotation.findById(req.params.id)
      .populate('supplier', 'companyName status')
      .session(session);
    if (!quotation) throw ApiError.notFound('Quotation not found.');

    if (
      ![
        QUOTATION_STATUS.SUBMITTED,
        QUOTATION_STATUS.UNDER_REVIEW,
        QUOTATION_STATUS.SHORTLISTED,
      ].includes(quotation.status)
    ) {
      throw ApiError.conflict(`Quotation in status "${quotation.status}" cannot be selected.`);
    }
    if (quotation.supplier?.status !== SUPPLIER_STATUS.ACTIVE) {
      throw ApiError.conflict('Cannot select a quotation from an inactive or suspended supplier.');
    }
    if (new Date(quotation.validUntil) < new Date()) {
      throw ApiError.conflict('Cannot select an expired quotation.');
    }

    const pr = await PurchaseRequest.findById(quotation.purchaseRequest).session(session);
    if (!pr || pr.status !== PURCHASE_REQUEST_STATUS.APPROVED) {
      throw ApiError.conflict('Associated purchase request is no longer approved for selection.');
    }

    if (quotation.currency !== pr.currency || !coversRequest(pr, quotation.items)) {
      throw ApiError.conflict('Selection requires matching currency, items and quantities.');
    }

    const existingSelected = await Quotation.exists({
      purchaseRequest: pr._id,
      status: QUOTATION_STATUS.SELECTED,
      _id: { $ne: quotation._id },
    }).session(session);
    if (existingSelected) {
      throw ApiError.conflict('Another quotation has already been selected for this purchase request.');
    }

    const now = new Date();
    quotation.status = QUOTATION_STATUS.SELECTED;
    quotation.selectedAt = now;
    await quotation.save({ session });

    // Reject competing open quotations cleanly
    await Quotation.updateMany(
      {
        purchaseRequest: pr._id,
        _id: { $ne: quotation._id },
        status: {
          $in: [
            QUOTATION_STATUS.SUBMITTED,
            QUOTATION_STATUS.UNDER_REVIEW,
            QUOTATION_STATUS.SHORTLISTED,
          ],
        },
      },
      {
        $inc: { __v: 1 },
        $set: {
          status: QUOTATION_STATUS.REJECTED,
          rejectedAt: now,
          rejectionReason: 'Another quotation was selected for this purchase request.',
        },
      },
      { session }
    );

    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.SELECT,
      entityType: ENTITY_TYPES.QUOTATION,
      entityId: quotation._id,
      updatedState: {
        status: quotation.status,
        supplier: quotation.supplier?._id,
        purchaseRequest: pr._id,
        totalAmountPaise: quotation.totalAmountPaise,
      },
      session,
    });

    await notifyRoles({
      roles: [ROLES.SUPPLIER],
      supplierId: quotation.supplier?._id,
      title: `Quotation selected: ${quotation.quotationNumber}`,
      message: `Your quotation ${quotation.quotationNumber} was selected for ${pr.requestNumber}.`,
      type: NOTIFICATION_TYPES.APPROVAL,
      relatedEntityType: ENTITY_TYPES.QUOTATION,
      relatedEntityId: quotation._id,
      session,
    });

    return quotation;
  });

  return sendSuccess(res, {
    message: 'Quotation selected successfully.',
    data: result,
  });
});

/**
 * POST /api/v1/quotations/:id/reject
 */
export const rejectQuotation = asyncHandler(async (req, res) => {
  const quotation = await Quotation.findById(req.params.id);
  if (!quotation) throw ApiError.notFound('Quotation not found.');

  if ([QUOTATION_STATUS.SELECTED, QUOTATION_STATUS.REJECTED, QUOTATION_STATUS.WITHDRAWN].includes(quotation.status)) {
    throw ApiError.conflict(`Quotation in status "${quotation.status}" cannot be rejected.`);
  }

  quotation.status = QUOTATION_STATUS.REJECTED;
  quotation.rejectedAt = new Date();
  quotation.rejectionReason = req.body?.reason?.trim() || 'Rejected during procurement review.';
  await quotation.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.REJECT,
    entityType: ENTITY_TYPES.QUOTATION,
    entityId: quotation._id,
    updatedState: { status: quotation.status, rejectionReason: quotation.rejectionReason },
  });

  return sendSuccess(res, {
    message: 'Quotation rejected successfully.',
    data: quotation,
  });
});

/**
 * GET /api/v1/quotations/compare/:purchaseRequestId
 */
export const compareQuotations = asyncHandler(async (req, res) => {
  const purchaseRequest = await PurchaseRequest.findById(req.params.purchaseRequestId);
  if (!purchaseRequest) {
    throw ApiError.notFound('Purchase request not found.');
  }

  requireManagerDepartment(req.auth, purchaseRequest);
  const quotations = await Quotation.find({ purchaseRequest: purchaseRequest._id })
    .populate(
      'supplier',
      'companyName supplierCode rating status estimatedLeadTimeDays totalOrders completedOrders delayedOrders'
    )
    .lean();

  const comparison = rankQuotations({ purchaseRequest, quotations });

  return sendSuccess(res, {
    message: 'Quotation comparison and explainable recommendations generated.',
    data: {
      purchaseRequest: {
        id: purchaseRequest._id,
        requestNumber: purchaseRequest.requestNumber,
        title: purchaseRequest.title,
        currency: purchaseRequest.currency,
        estimatedTotalPaise: purchaseRequest.estimatedTotalPaise,
      },
      ...comparison,
    },
  });
});
