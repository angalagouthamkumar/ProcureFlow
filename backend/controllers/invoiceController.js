import fs from 'node:fs';
import GoodsReceipt from '../models/GoodsReceipt.js';
import Invoice from '../models/Invoice.js';
import PurchaseOrder from '../models/PurchaseOrder.js';
import { ApiError, sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  AUDIT_ACTIONS,
  ENTITY_TYPES,
  INVOICE_STATUS,
  INVOICE_STATUS_VALUES,
  NOTIFICATION_TYPES,
  PURCHASE_ORDER_STATUS,
  ROLES,
  THREE_WAY_MATCH_STATUS,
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
import { performThreeWayMatch } from '../services/invoiceMatchingService.js';
import { notifyRoles } from '../services/notificationService.js';
import { recordAuditEvent } from '../services/auditService.js';
import { removeUploadedFileSafe, resolvePrivateUploadPath } from '../middleware/uploadMiddleware.js';

async function validateReceipts(ids, purchaseOrder, session = null) {
  if (ids?.length && await GoodsReceipt.countDocuments({ _id: { $in: ids }, purchaseOrder }).session(session) !== ids.length) {
    throw ApiError.badRequest('Each receipt must be unique and belong to this order.');
  }
}

const INVOICE_SORT_FIELDS = [
  'internalInvoiceNumber',
  'supplierInvoiceNumber',
  'invoiceDate',
  'dueDate',
  'grandTotalPaise',
  'outstandingAmountPaise',
  'status',
  'threeWayMatchStatus',
  'createdAt',
];

function computeInvoiceTotals(rawItems, shippingChargesPaise = 0) {
  const computed = calculateDocumentTotals({
    items: rawItems.map((i) => ({
      quantity: Number(i.quantity),
      unitPricePaise: i.unitPricePaise,
      discountPaise: i.discountPaise || 0,
      gstRatePercent: i.gstRate || 0,
    })),
    shippingChargesPaise,
  });

  const normalizedItems = rawItems.map((raw, idx) => ({
    product: raw.product || null,
    description: raw.description.trim(),
    quantity: Number(raw.quantity),
    unitPricePaise: raw.unitPricePaise,
    discountPaise: computed.items[idx].discountPaise,
    gstRate: raw.gstRate || 0,
    taxAmountPaise: computed.items[idx].taxAmountPaise,
    lineTotalPaise: computed.items[idx].lineTotalPaise,
  }));

  return {
    items: normalizedItems,
    subtotalPaise: computed.subtotalPaise,
    taxTotalPaise: computed.taxTotalPaise,
    shippingChargesPaise: computed.shippingChargesPaise,
    grandTotalPaise: computed.grandTotalPaise,
  };
}

function pushInvoiceHistory(invoice, user, fromStatus, toStatus, comments = '') {
  invoice.statusHistory.push({
    actor: user._id,
    role: user.role,
    fromStatus,
    toStatus,
    comments,
    changedAt: new Date(),
  });
}

/**
 * GET /api/v1/invoices
 */
export const listInvoices = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, INVOICE_SORT_FIELDS, { createdAt: -1 });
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

  if (req.query.purchaseOrder) {
    if (!isValidObjectId(String(req.query.purchaseOrder))) {
      throw ApiError.badRequest('Invalid purchaseOrder filter ID.');
    }
    filter.purchaseOrder = req.query.purchaseOrder;
  }

  if (req.query.status) {
    if (!INVOICE_STATUS_VALUES.includes(req.query.status)) {
      throw ApiError.badRequest('Invalid invoice status filter.');
    }
    filter.status = req.query.status;
  }

  const searchRegex = buildSafeRegex(req.query.search);
  if (searchRegex) {
    filter.$or = [{ internalInvoiceNumber: searchRegex }, { supplierInvoiceNumber: searchRegex }];
  }

  const [items, total] = await Promise.all([
    Invoice.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate([
        { path: 'supplier', select: 'companyName supplierCode' },
        { path: 'purchaseOrder', select: 'orderNumber status grandTotalPaise' },
      ]),
    Invoice.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Invoices retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * POST /api/v1/invoices
 */
export const createInvoice = asyncHandler(async (req, res) => {
  try {
    // Serialize child creation with competing writes and closure of the parent.
    const invoice = await runInTransaction(async (session) => {
      const po = await PurchaseOrder.findByIdAndUpdate(req.body.purchaseOrder, { $inc: { __v: 1 } }, { session, returnDocument: "after" });
      if (!po) throw ApiError.badRequest('Referenced purchase order does not exist.');

      if (
        [
          PURCHASE_ORDER_STATUS.COMPLETED,
          PURCHASE_ORDER_STATUS.DRAFT,
          PURCHASE_ORDER_STATUS.PENDING,
          PURCHASE_ORDER_STATUS.CANCELLED,
        ].includes(po.status)
      ) {
        throw ApiError.conflict(`Cannot create an invoice for a purchase order in status "${po.status}".`);
      }

      if (req.user.role === ROLES.SUPPLIER && String(po.supplier) !== req.auth.supplierId) {
        throw ApiError.forbidden('Suppliers can only submit invoices for their own purchase orders.');
      }

      await validateReceipts(req.body.goodsReceipts, po._id, session);
      if (req.body.currency && req.body.currency.toUpperCase() !== po.currency) {
        throw ApiError.conflict('Invoice currency must match the order.');
      }
      const supplierInvoiceNumber = req.body.supplierInvoiceNumber.trim().toUpperCase();
      const duplicate = await Invoice.exists({
        supplier: po.supplier,
        supplierInvoiceNumber,
      }).session(session);
      if (duplicate) {
        throw ApiError.conflict(
          `Invoice number "${supplierInvoiceNumber}" already exists for this supplier.`,
          [{ field: 'supplierInvoiceNumber', message: 'Duplicate supplier invoice number.' }]
        );
      }

      const totals = computeInvoiceTotals(req.body.items, req.body.shippingChargesPaise || 0);
      const internalInvoiceNumber = await generateUniqueIdentifier({
        prefix: 'INV',
        Model: Invoice,
        field: 'internalInvoiceNumber',
      });

      const isSupplierActor = req.user.role === ROLES.SUPPLIER;
      const [invoice] = await Invoice.create([{
        supplierInvoiceNumber,
        internalInvoiceNumber,
        supplier: po.supplier,
        purchaseOrder: po._id,
        goodsReceipts: req.body.goodsReceipts || [],
        ...totals,
        invoiceDate: new Date(req.body.invoiceDate),
        dueDate: new Date(req.body.dueDate),
        amountPaidPaise: 0,
        outstandingAmountPaise: totals.grandTotalPaise,
        currency: (req.body.currency || po.currency || 'INR').toUpperCase(),
        documentPath: req.uploadedRelativePath || null,
        status: isSupplierActor ? INVOICE_STATUS.SUBMITTED : INVOICE_STATUS.DRAFT,
        submittedAt: isSupplierActor ? new Date() : null,
        threeWayMatchStatus: THREE_WAY_MATCH_STATUS.PENDING,
        createdBy: req.user._id,
        statusHistory: [
          {
            actor: req.user._id,
            role: req.user.role,
            fromStatus: null,
            toStatus: isSupplierActor ? INVOICE_STATUS.SUBMITTED : INVOICE_STATUS.DRAFT,
            comments: 'Invoice created.',
            changedAt: new Date(),
          },
        ],
      }], { session });

      await recordAuditEvent({
        session,
        req,
        action: AUDIT_ACTIONS.CREATE,
        entityType: ENTITY_TYPES.INVOICE,
        entityId: invoice._id,
        updatedState: {
          internalInvoiceNumber: invoice.internalInvoiceNumber,
          supplierInvoiceNumber: invoice.supplierInvoiceNumber,
          grandTotalPaise: invoice.grandTotalPaise,
          status: invoice.status,
        },
      });

      await notifyRoles({
          session,
        roles: [ROLES.FINANCE_OFFICER, ROLES.ADMIN],
        excludeUserIds: [req.user._id],
        title: `New invoice: ${invoice.internalInvoiceNumber}`,
        message: `Invoice ${invoice.supplierInvoiceNumber} (${invoice.grandTotalPaise} paise) created against ${po.orderNumber}.`,
        type: NOTIFICATION_TYPES.INVOICE_UPDATE,
        relatedEntityType: ENTITY_TYPES.INVOICE,
        relatedEntityId: invoice._id,
      });
      return invoice;
    });
    req.uploadCommitted = true;
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Invoice created successfully.',
      data: invoice,
    });
  } catch (err) {
    if (!req.uploadCommitted && req.uploadedRelativePath) removeUploadedFileSafe(req.uploadedRelativePath);
    throw err;
  }
});

/**
 * GET /api/v1/invoices/:id
 */
export const getInvoiceById = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id).populate([
    { path: 'supplier', select: 'companyName supplierCode email gstin' },
    { path: 'purchaseOrder', select: 'orderNumber status grandTotalPaise currency items' },
    { path: 'goodsReceipts', select: 'receiptNumber status receiptDate' },
  ]);

  if (!invoice) throw ApiError.notFound('Invoice not found.');
  if (
    req.user.role === ROLES.SUPPLIER &&
    String(invoice.supplier?._id || invoice.supplier) !== req.auth.supplierId
  ) {
    throw ApiError.forbidden('Suppliers can only view their own invoices.');
  }

  return sendSuccess(res, {
    message: 'Invoice retrieved successfully.',
    data: invoice,
  });
});

/**
 * GET /api/v1/invoices/:id/document
 */
export const downloadInvoiceDocument = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id).select('internalInvoiceNumber supplier documentPath');
  if (!invoice) throw ApiError.notFound('Invoice not found.');
  if (req.user.role === ROLES.SUPPLIER && String(invoice.supplier) !== req.auth.supplierId) {
    throw ApiError.forbidden('You do not have permission to access this invoice document.');
  }

  const filePath = resolvePrivateUploadPath(invoice.documentPath);
  if (!fs.existsSync(filePath)) {
    throw ApiError.notFound('Invoice document file not found.');
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${invoice.internalInvoiceNumber}.pdf"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return fs.createReadStream(filePath).pipe(res);
});

/**
 * PATCH /api/v1/invoices/:id
 */
export const updateInvoice = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) throw ApiError.notFound('Invoice not found.');

  if (req.user.role === ROLES.SUPPLIER) {
    if (String(invoice.supplier) !== req.auth.supplierId) {
      throw ApiError.forbidden('Suppliers can only update their own invoices.');
    }
    if (![INVOICE_STATUS.DRAFT, INVOICE_STATUS.DISCREPANCY].includes(invoice.status)) {
      throw ApiError.conflict('Suppliers can only modify draft or discrepancy invoices.');
    }
  } else if (
    [
      INVOICE_STATUS.APPROVED,
      INVOICE_STATUS.PARTIALLY_PAID,
      INVOICE_STATUS.PAID,
      INVOICE_STATUS.CANCELLED,
    ].includes(invoice.status)
  ) {
    throw ApiError.conflict(`Invoices in status "${invoice.status}" cannot be modified.`);
  }

  if (req.body.items || req.body.shippingChargesPaise !== undefined) {
    const totals = computeInvoiceTotals(
      req.body.items || invoice.items,
      req.body.shippingChargesPaise !== undefined
        ? req.body.shippingChargesPaise
        : invoice.shippingChargesPaise || 0
    );
    Object.assign(invoice, totals);
    invoice.outstandingAmountPaise = totals.grandTotalPaise - (invoice.amountPaidPaise || 0);
    // Reset match status whenever line items or amounts change
    if (invoice.status === INVOICE_STATUS.MATCHED) invoice.status = INVOICE_STATUS.SUBMITTED;
    invoice.threeWayMatchStatus = THREE_WAY_MATCH_STATUS.PENDING;
    invoice.discrepancies = [];
  }

  if (req.body.supplierInvoiceNumber) {
    invoice.supplierInvoiceNumber = req.body.supplierInvoiceNumber.trim().toUpperCase();
  }
  if (req.body.invoiceDate) invoice.invoiceDate = new Date(req.body.invoiceDate);
  if (req.body.dueDate) invoice.dueDate = new Date(req.body.dueDate);
  if (req.body.goodsReceipts) {
    await validateReceipts(req.body.goodsReceipts, invoice.purchaseOrder);
    invoice.goodsReceipts = req.body.goodsReceipts;
  }
  const oldPath = invoice.documentPath;
  if (req.uploadedRelativePath) invoice.documentPath = req.uploadedRelativePath;

  await invoice.save();
  if (req.uploadedRelativePath) {
    req.uploadCommitted = true;
    if (oldPath) removeUploadedFileSafe(oldPath);
  }

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: ENTITY_TYPES.INVOICE,
    entityId: invoice._id,
    updatedState: { grandTotalPaise: invoice.grandTotalPaise, status: invoice.status },
  });

  return sendSuccess(res, { message: 'Invoice updated successfully.', data: invoice });
});

/**
 * POST /api/v1/invoices/:id/submit
 */
export const submitInvoice = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) throw ApiError.notFound('Invoice not found.');

  if (req.user.role === ROLES.SUPPLIER && String(invoice.supplier) !== req.auth.supplierId) {
    throw ApiError.forbidden('Suppliers can only submit their own invoices.');
  }

  if (![INVOICE_STATUS.DRAFT, INVOICE_STATUS.DISCREPANCY].includes(invoice.status)) {
    throw ApiError.conflict(`Cannot submit invoice in status "${invoice.status}".`);
  }

  const prev = invoice.status;
  invoice.status = INVOICE_STATUS.SUBMITTED;
  invoice.submittedAt = new Date();
  pushInvoiceHistory(invoice, req.user, prev, invoice.status, 'Invoice submitted for matching.');
  await invoice.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.SUBMIT,
    entityType: ENTITY_TYPES.INVOICE,
    entityId: invoice._id,
    previousState: { status: prev },
    updatedState: { status: invoice.status },
  });

  return sendSuccess(res, { message: 'Invoice submitted for verification.', data: invoice });
});

/**
 * POST /api/v1/invoices/:id/match
 * Runs transactional three-way matching (PO vs GRNs vs Invoice).
 */
export const matchInvoice = asyncHandler(async (req, res) => {
  const result = await runInTransaction(async (session) => {
    const invoice = await Invoice.findById(req.params.id).session(session);
    if (!invoice) throw ApiError.notFound('Invoice not found.');

    if (
      [INVOICE_STATUS.APPROVED, INVOICE_STATUS.PARTIALLY_PAID, INVOICE_STATUS.PAID, INVOICE_STATUS.REJECTED, INVOICE_STATUS.CANCELLED].includes(
        invoice.status
      )
    ) {
      throw ApiError.conflict(`Invoice in status "${invoice.status}" cannot be re-matched.`);
    }

    // Serialize allocations so concurrent matches cannot consume the same receipts.
    const po = await PurchaseOrder.findByIdAndUpdate(invoice.purchaseOrder, { $inc: { __v: 1 } }, { session, returnDocument: "after" });
    if (!po) throw ApiError.conflict('Associated purchase order not found.');

    const matchResult = await performThreeWayMatch({
      invoice,
      purchaseOrder: po,
      session,
    });

    const prevStatus = invoice.status;
    invoice.goodsReceipts = matchResult.receiptIds;
    invoice.discrepancies = matchResult.discrepancies;
    invoice.matchedAt = new Date();

    const wantOverride = Boolean(req.body?.override);
    if (matchResult.matchStatus === THREE_WAY_MATCH_STATUS.MATCHED) {
      invoice.threeWayMatchStatus = THREE_WAY_MATCH_STATUS.MATCHED;
      invoice.status = INVOICE_STATUS.MATCHED;
      pushInvoiceHistory(invoice, req.user, prevStatus, invoice.status, 'Three-way match passed.');
    } else if (wantOverride) {
      if (invoice.currency !== po.currency || String(invoice.supplier) !== String(po.supplier)) {
        throw ApiError.conflict('Supplier and currency must match the order.');
      }
      const reason = req.body?.overrideReason?.trim();
      if (!reason) {
        throw ApiError.badRequest('A documented overrideReason is required to override matching discrepancies.');
      }
      invoice.threeWayMatchStatus = THREE_WAY_MATCH_STATUS.OVERRIDE_APPROVED;
      invoice.matchOverrideReason = reason;
      invoice.matchOverrideBy = req.user._id;
      invoice.status = INVOICE_STATUS.MATCHED;
      pushInvoiceHistory(invoice, req.user, prevStatus, invoice.status, `Match override approved: ${reason}`);
    } else {
      invoice.threeWayMatchStatus = matchResult.matchStatus;
      invoice.status = INVOICE_STATUS.DISCREPANCY;
      pushInvoiceHistory(
        invoice,
        req.user,
        prevStatus,
        invoice.status,
        `Three-way match flagged ${matchResult.discrepancies.length} discrepancy(ies).`
      );
    }

    await invoice.save({ session });

    await recordAuditEvent({
      req,
      action: wantOverride && matchResult.matchStatus !== THREE_WAY_MATCH_STATUS.MATCHED
        ? AUDIT_ACTIONS.OVERRIDE_MATCH
        : AUDIT_ACTIONS.MATCH,
      entityType: ENTITY_TYPES.INVOICE,
      entityId: invoice._id,
      previousState: { status: prevStatus },
      updatedState: {
        status: invoice.status,
        threeWayMatchStatus: invoice.threeWayMatchStatus,
        discrepancyCount: matchResult.discrepancies.length,
        matchOverrideReason: invoice.matchOverrideReason || undefined,
      },
      session,
    });

    if (invoice.status === INVOICE_STATUS.DISCREPANCY) {
      await notifyRoles({
        roles: [ROLES.FINANCE_OFFICER, ROLES.PROCUREMENT_OFFICER],
        title: `Invoice discrepancy: ${invoice.internalInvoiceNumber}`,
        message: `Three-way matching detected ${matchResult.discrepancies.length} discrepancy(ies) on ${invoice.internalInvoiceNumber}.`,
        type: NOTIFICATION_TYPES.WARNING,
        relatedEntityType: ENTITY_TYPES.INVOICE,
        relatedEntityId: invoice._id,
        session,
      });
    }

    return { invoice, matchResult };
  });

  return sendSuccess(res, {
    message:
      result.invoice.status === INVOICE_STATUS.MATCHED
        ? 'Three-way matching succeeded.'
        : 'Three-way matching detected discrepancies requiring review.',
    data: result,
  });
});

/**
 * POST /api/v1/invoices/:id/approve
 * Only matched (or explicitly override-approved) invoices can be approved for payment.
 */
export const approveInvoice = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) throw ApiError.notFound('Invoice not found.');

  if (invoice.status !== INVOICE_STATUS.MATCHED) {
    throw ApiError.conflict(
      'Only three-way matched invoices (or explicitly override-approved invoices) can be approved.'
    );
  }
  if (
    ![THREE_WAY_MATCH_STATUS.MATCHED, THREE_WAY_MATCH_STATUS.OVERRIDE_APPROVED].includes(
      invoice.threeWayMatchStatus
    )
  ) {
    throw ApiError.conflict('Invoice has unresolved three-way matching discrepancies.');
  }

  const prev = invoice.status;
  invoice.status = INVOICE_STATUS.APPROVED;
  invoice.approvedAt = new Date();
  pushInvoiceHistory(invoice, req.user, prev, invoice.status, 'Invoice approved for payment.');
  await invoice.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.APPROVE,
    entityType: ENTITY_TYPES.INVOICE,
    entityId: invoice._id,
    previousState: { status: prev },
    updatedState: { status: invoice.status, grandTotalPaise: invoice.grandTotalPaise },
  });

  await notifyRoles({
    roles: [ROLES.SUPPLIER],
    supplierId: invoice.supplier,
    title: `Invoice approved: ${invoice.supplierInvoiceNumber}`,
    message: `Your invoice ${invoice.supplierInvoiceNumber} has been approved for payment.`,
    type: NOTIFICATION_TYPES.INVOICE_UPDATE,
    relatedEntityType: ENTITY_TYPES.INVOICE,
    relatedEntityId: invoice._id,
  });

  return sendSuccess(res, { message: 'Invoice approved for payment.', data: invoice });
});

/**
 * POST /api/v1/invoices/:id/reject
 */
export const rejectInvoice = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) throw ApiError.notFound('Invoice not found.');

  if ([INVOICE_STATUS.PARTIALLY_PAID, INVOICE_STATUS.PAID, INVOICE_STATUS.REJECTED, INVOICE_STATUS.CANCELLED].includes(invoice.status)) {
    throw ApiError.conflict(`Invoice in status "${invoice.status}" cannot be rejected.`);
  }

  const prev = invoice.status;
  invoice.status = INVOICE_STATUS.REJECTED;
  invoice.rejectedAt = new Date();
  invoice.rejectionReason = req.body.reason.trim();
  pushInvoiceHistory(invoice, req.user, prev, invoice.status, invoice.rejectionReason);
  await invoice.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.REJECT,
    entityType: ENTITY_TYPES.INVOICE,
    entityId: invoice._id,
    previousState: { status: prev },
    updatedState: { status: invoice.status, rejectionReason: invoice.rejectionReason },
  });

  await notifyRoles({
    roles: [ROLES.SUPPLIER],
    supplierId: invoice.supplier,
    title: `Invoice rejected: ${invoice.supplierInvoiceNumber}`,
    message: `Your invoice ${invoice.supplierInvoiceNumber} was rejected: ${invoice.rejectionReason}`,
    type: NOTIFICATION_TYPES.REJECTION,
    relatedEntityType: ENTITY_TYPES.INVOICE,
    relatedEntityId: invoice._id,
  });

  return sendSuccess(res, { message: 'Invoice rejected.', data: invoice });
});
