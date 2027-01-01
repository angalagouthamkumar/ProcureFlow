import Payment from '../models/Payment.js';
import Invoice from '../models/Invoice.js';
import PurchaseOrder from '../models/PurchaseOrder.js';
import { ApiError, sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  AUDIT_ACTIONS,
  ENTITY_TYPES,
  INVOICE_STATUS,
  NOTIFICATION_TYPES,
  PAYMENT_STATUS,
  PAYMENT_STATUS_VALUES,
  ROLES,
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
  recordBudgetExpenditure,
  reverseBudgetExpenditure,
} from '../services/budgetService.js';
import { notifyRoles } from '../services/notificationService.js';
import { recordAuditEvent } from '../services/auditService.js';

const PAYMENT_SORT_FIELDS = [
  'paymentReference',
  'amountPaise',
  'paymentDate',
  'paymentMethod',
  'status',
  'createdAt',
];

/**
 * GET /api/v1/payments
 */
export const listPayments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, PAYMENT_SORT_FIELDS, { paymentDate: -1 });
  const filter = {};

  if (req.query.supplier) {
    if (!isValidObjectId(String(req.query.supplier))) throw ApiError.badRequest('Invalid supplier ID.');
    filter.supplier = req.query.supplier;
  }
  if (req.query.invoice) {
    if (!isValidObjectId(String(req.query.invoice))) throw ApiError.badRequest('Invalid invoice ID.');
    filter.invoice = req.query.invoice;
  }
  if (req.query.purchaseOrder) {
    if (!isValidObjectId(String(req.query.purchaseOrder))) throw ApiError.badRequest('Invalid PO ID.');
    filter.purchaseOrder = req.query.purchaseOrder;
  }
  if (req.query.status) {
    if (!PAYMENT_STATUS_VALUES.includes(req.query.status)) throw ApiError.badRequest('Invalid status filter.');
    filter.status = req.query.status;
  }

  const searchRegex = buildSafeRegex(req.query.search);
  if (searchRegex) {
    filter.$or = [{ paymentReference: searchRegex }, { transactionReference: searchRegex }];
  }

  const [items, total] = await Promise.all([
    Payment.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate([
        { path: 'supplier', select: 'companyName supplierCode' },
        { path: 'invoice', select: 'internalInvoiceNumber supplierInvoiceNumber status grandTotalPaise outstandingAmountPaise' },
        { path: 'purchaseOrder', select: 'orderNumber status' },
        { path: 'recordedBy', select: 'name email role' },
      ]),
    Payment.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Payment records retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * POST /api/v1/payments
 * Records an external manual payment inside a MongoDB transaction.
 * Atomically updates Invoice paid/outstanding balances and transfers PO budget
 * reservation from committed -> spent.
 */
export const recordPayment = asyncHandler(async (req, res) => {
  const idempotencyKey = extractIdempotencyKey(req);
  const scope = 'payment:record';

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

    const invoice = await Invoice.findById(req.body.invoice).session(session);
    if (!invoice) throw ApiError.badRequest('Referenced invoice does not exist.');

    if (![INVOICE_STATUS.APPROVED, INVOICE_STATUS.PARTIALLY_PAID].includes(invoice.status)) {
      throw ApiError.conflict(
        `Payments can only be recorded against approved or partially_paid invoices (current: "${invoice.status}").`
      );
    }

    const amountPaise = req.body.amountPaise;
    if (amountPaise > invoice.outstandingAmountPaise) {
      throw ApiError.conflict(
        `Overpayment rejected: payment (${amountPaise} paise) exceeds outstanding invoice balance (${invoice.outstandingAmountPaise} paise).`,
        [],
        'OVERPAYMENT'
      );
    }

    const txRef = req.body.transactionReference.trim();
    const dupTx = await Payment.exists({
      invoice: invoice._id,
      transactionReference: txRef,
      status: PAYMENT_STATUS.COMPLETED,
    }).session(session);
    if (dupTx) {
      throw ApiError.conflict(
        `A completed payment with transaction reference "${txRef}" already exists for this invoice.`
      );
    }

    const po = await PurchaseOrder.findById(invoice.purchaseOrder).session(session);
    if (!po) throw ApiError.conflict('Associated purchase order not found.');

    if (po.status === 'cancelled' || invoice.currency !== po.currency || String(invoice.supplier) !== String(po.supplier)) {
      throw ApiError.conflict('Payment requires an uncancelled order with matching supplier and currency.');
    }

    // Atomic conditional update to prevent concurrent overpayment
    const nextPaid = invoice.amountPaidPaise + amountPaise;
    const nextOutstanding = invoice.grandTotalPaise - nextPaid;
    const nextInvoiceStatus =
      nextOutstanding === 0 ? INVOICE_STATUS.PAID : INVOICE_STATUS.PARTIALLY_PAID;

    const updatedInvoice = await Invoice.findOneAndUpdate(
      {
        _id: invoice._id,
        status: { $in: [INVOICE_STATUS.APPROVED, INVOICE_STATUS.PARTIALLY_PAID] },
        outstandingAmountPaise: { $gte: amountPaise },
      },
      {
        $inc: {
          __v: 1,
          amountPaidPaise: amountPaise,
          outstandingAmountPaise: -amountPaise,
        },
        $set: { status: nextInvoiceStatus },
        $push: {
          statusHistory: {
            actor: req.user._id,
            role: req.user.role,
            fromStatus: invoice.status,
            toStatus: nextInvoiceStatus,
            comments: `External payment recorded (${amountPaise} paise, ref: ${txRef}).`,
            changedAt: new Date(),
          },
        },
      },
      { returnDocument: 'after', session }
    );

    if (!updatedInvoice) {
      throw ApiError.conflict('Concurrent payment prevented overpayment. Please refresh invoice balance.');
    }

    // Reconcile budget: move min(amountPaise, po.budgetReservedAmountPaise) from committed -> spent
    let budgetSummary = null;
    if (po.budget) {
      const releaseCommittedPaise = Math.min(amountPaise, po.budgetReservedAmountPaise || 0);
      budgetSummary = await recordBudgetExpenditure({
        budgetId: po.budget,
        amountPaise,
        releaseCommittedPaise,
        session,
      });
      po.budgetReservedAmountPaise = Math.max(
        0,
        (po.budgetReservedAmountPaise || 0) - releaseCommittedPaise
      );
      await po.save({ session });

      await recordAuditEvent({
        req,
        action: AUDIT_ACTIONS.BUDGET_SPEND,
        entityType: ENTITY_TYPES.BUDGET,
        entityId: po.budget,
        updatedState: budgetSummary,
        metadata: {
          purchaseOrder: po.orderNumber,
          invoice: invoice.internalInvoiceNumber,
          amountPaise,
          releaseCommittedPaise,
        },
        session,
      });
    }

    const paymentReference = await generateUniqueIdentifier({
      prefix: 'PAY',
      Model: Payment,
      field: 'paymentReference',
    });

    const [payment] = await Payment.create(
      [
        {
          paymentReference,
          supplier: invoice.supplier,
          invoice: invoice._id,
          purchaseOrder: po._id,
          amountPaise,
          currency: invoice.currency,
          paymentMethod: req.body.paymentMethod,
          transactionReference: txRef,
          paymentDate: req.body.paymentDate ? new Date(req.body.paymentDate) : new Date(),
          status: PAYMENT_STATUS.COMPLETED,
          recordedBy: req.user._id,
          remarks: req.body.remarks || '',
          isExternalRecord: true,
        },
      ],
      { session }
    );

    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.PAYMENT_RECORD,
      entityType: ENTITY_TYPES.PAYMENT,
      entityId: payment._id,
      updatedState: {
        paymentReference: payment.paymentReference,
        amountPaise: payment.amountPaise,
        invoiceStatus: updatedInvoice.status,
        outstandingAmountPaise: updatedInvoice.outstandingAmountPaise,
      },
      session,
    });

    await notifyRoles({
      roles: [ROLES.SUPPLIER],
      supplierId: invoice.supplier,
      title: `Payment recorded: ${payment.paymentReference}`,
      message: `Payment of ${amountPaise} paise recorded for invoice ${invoice.supplierInvoiceNumber}.`,
      type: NOTIFICATION_TYPES.PAYMENT_UPDATE,
      relatedEntityType: ENTITY_TYPES.PAYMENT,
      relatedEntityId: payment._id,
      session,
    });

    const responseBody = {
      success: true,
      message: 'External payment recorded and balances reconciled.',
      data: {
        payment,
        invoice: updatedInvoice,
        budget: budgetSummary,
      },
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
 * GET /api/v1/payments/:id
 */
export const getPaymentById = asyncHandler(async (req, res) => {
  const payment = await Payment.findById(req.params.id).populate([
    { path: 'supplier', select: 'companyName supplierCode email' },
    { path: 'invoice', select: 'internalInvoiceNumber supplierInvoiceNumber status grandTotalPaise amountPaidPaise outstandingAmountPaise' },
    { path: 'purchaseOrder', select: 'orderNumber status' },
    { path: 'recordedBy', select: 'name email role' },
    { path: 'reversedBy', select: 'name email role' },
  ]);

  if (!payment) throw ApiError.notFound('Payment record not found.');

  return sendSuccess(res, {
    message: 'Payment record retrieved successfully.',
    data: payment,
  });
});

/**
 * POST /api/v1/payments/:id/reverse
 * Preserves the original payment record, marks it reversed, and restores invoice + budget balances atomically.
 */
export const reversePayment = asyncHandler(async (req, res) => {
  const result = await runInTransaction(async (session) => {
    const payment = await Payment.findById(req.params.id).session(session);
    if (!payment) throw ApiError.notFound('Payment record not found.');

    if (payment.status !== PAYMENT_STATUS.COMPLETED) {
      throw ApiError.conflict(`Only completed payments can be reversed (current: "${payment.status}").`);
    }

    const invoice = await Invoice.findById(payment.invoice).session(session);
    const po = await PurchaseOrder.findById(payment.purchaseOrder).session(session);
    if (!invoice || !po) throw ApiError.conflict('Linked invoice or purchase order not found.');

    const nextPaid = Math.max(0, invoice.amountPaidPaise - payment.amountPaise);
    const nextOutstanding = invoice.grandTotalPaise - nextPaid;
    const prevInvStatus = invoice.status;
    invoice.amountPaidPaise = nextPaid;
    invoice.outstandingAmountPaise = nextOutstanding;
    invoice.status = nextPaid === 0 ? INVOICE_STATUS.APPROVED : INVOICE_STATUS.PARTIALLY_PAID;
    invoice.statusHistory.push({
      actor: req.user._id,
      role: req.user.role,
      fromStatus: prevInvStatus,
      toStatus: invoice.status,
      comments: `Payment ${payment.paymentReference} reversed: ${req.body.reason}`,
      changedAt: new Date(),
    });
    await invoice.save({ session });

    if (po.budget) {
      // Restore spent -> committed only if PO is still open (not cancelled)
      const restoreCommitted =
        po.status !== 'cancelled' && po.status !== 'completed' ? payment.amountPaise : 0;
      await reverseBudgetExpenditure({
        budgetId: po.budget,
        amountPaise: payment.amountPaise,
        restoreCommittedPaise: restoreCommitted,
        session,
      });
      if (restoreCommitted > 0) {
        po.budgetReservedAmountPaise = (po.budgetReservedAmountPaise || 0) + restoreCommitted;
        await po.save({ session });
      }
    }

    payment.status = PAYMENT_STATUS.REVERSED;
    payment.reversedAt = new Date();
    payment.reversedBy = req.user._id;
    payment.reversalReason = req.body.reason.trim();
    await payment.save({ session });

    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.PAYMENT_REVERSE,
      entityType: ENTITY_TYPES.PAYMENT,
      entityId: payment._id,
      previousState: { status: PAYMENT_STATUS.COMPLETED },
      updatedState: {
        status: PAYMENT_STATUS.REVERSED,
        reversalReason: payment.reversalReason,
        invoiceStatus: invoice.status,
        outstandingAmountPaise: invoice.outstandingAmountPaise,
      },
      session,
    });

    return { payment, invoice };
  });

  return sendSuccess(res, {
    message: 'Payment reversed and balances restored.',
    data: result,
  });
});
