import GoodsReceipt from '../models/GoodsReceipt.js';
import PurchaseOrder from '../models/PurchaseOrder.js';
import { ApiError, sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  AUDIT_ACTIONS,
  ENTITY_TYPES,
  GOODS_RECEIPT_STATUS,
  NOTIFICATION_TYPES,
  PURCHASE_ORDER_STATUS,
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
import { applyAcceptedReceiptToInventory } from '../services/inventoryService.js';
import { notifyRoles } from '../services/notificationService.js';
import { recordAuditEvent } from '../services/auditService.js';

const GRN_SORT_FIELDS = ['receiptNumber', 'receiptDate', 'status', 'createdAt'];

const RECEIVABLE_PO_STATUSES = [
  PURCHASE_ORDER_STATUS.CONFIRMED,
  PURCHASE_ORDER_STATUS.SHIPPED,
  PURCHASE_ORDER_STATUS.PARTIALLY_DELIVERED,
];

function matchPoItem(poItems, receiptItem) {
  if (receiptItem.product) {
    return poItems.find((p) => p.product && String(p.product) === String(receiptItem.product));
  }
  const normDesc = String(receiptItem.description || '').trim().toLowerCase();
  return poItems.find(
    (p) => String(p.nameSnapshot || '').trim().toLowerCase() === normDesc
  );
}

/**
 * GET /api/v1/goods-receipts
 */
export const listGoodsReceipts = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, GRN_SORT_FIELDS, { createdAt: -1 });
  const filter = {};

  if (req.query.purchaseOrder) {
    if (!isValidObjectId(String(req.query.purchaseOrder))) {
      throw ApiError.badRequest('Invalid purchaseOrder filter ID.');
    }
    filter.purchaseOrder = req.query.purchaseOrder;
  }

  if (req.auth.role === ROLES.MANAGER) {
    if (!req.auth.departmentId) throw ApiError.forbidden('Department assignment required.');
    const scope = { department: req.auth.departmentId };
    if (filter.purchaseOrder) scope._id = filter.purchaseOrder;
    filter.purchaseOrder = { $in: await PurchaseOrder.distinct('_id', scope) };
  }

  if (req.query.supplier) {
    if (!isValidObjectId(String(req.query.supplier))) {
      throw ApiError.badRequest('Invalid supplier filter ID.');
    }
    filter.supplier = req.query.supplier;
  }

  const searchRegex = buildSafeRegex(req.query.search);
  if (searchRegex) {
    filter.$or = [{ receiptNumber: searchRegex }, { deliveryNoteNumber: searchRegex }];
  }

  const [items, total] = await Promise.all([
    GoodsReceipt.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate([
        { path: 'purchaseOrder', select: 'orderNumber status department' },
        { path: 'supplier', select: 'companyName supplierCode' },
        { path: 'receivedBy', select: 'name email role' },
      ]),
    GoodsReceipt.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Goods receipts retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * POST /api/v1/goods-receipts
 * Atomically creates a GRN, updates PO deliveredQuantity & status, and updates Inventory
 * ONLY by accepted quantities inside a single MongoDB transaction.
 */
export const createGoodsReceipt = asyncHandler(async (req, res) => {
  const idempotencyKey = extractIdempotencyKey(req);
  const scope = 'goods-receipt:create';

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

    const po = await PurchaseOrder.findById(req.body.purchaseOrder).session(session);
    if (!po) throw ApiError.badRequest('Referenced purchase order does not exist.');

    if (!RECEIVABLE_PO_STATUSES.includes(po.status)) {
      throw ApiError.conflict(
        `Cannot record goods receipt for purchase order in status "${po.status}". Allowed: ${RECEIVABLE_PO_STATUSES.join(', ')}.`
      );
    }

    const warehouseLocation = (req.body.warehouseLocation || 'MAIN').trim().toUpperCase();
    const receiptItems = [];

    for (const raw of req.body.items) {
      const poItem = matchPoItem(po.items, raw);
      if (!poItem) {
        throw ApiError.badRequest(
          `Received item "${raw.description}" does not match any item on purchase order ${po.orderNumber}.`
        );
      }

      const receivedQty = Number(raw.receivedQuantity || 0);
      const acceptedQty = Number(raw.acceptedQuantity || 0);
      const rejectedQty = Number(raw.rejectedQuantity || 0);
      const damagedQty = Number(raw.damagedQuantity || 0);

      if (Math.abs(acceptedQty + rejectedQty - receivedQty) > 1e-6) {
        throw ApiError.badRequest(
          `Item "${raw.description}": acceptedQuantity (${acceptedQty}) + rejectedQuantity (${rejectedQty}) must equal receivedQuantity (${receivedQty}).`
        );
      }

      if (damagedQty > rejectedQty) {
        throw ApiError.badRequest(
          `Item "${raw.description}": damagedQuantity (${damagedQty}) cannot exceed rejectedQuantity (${rejectedQty}).`
        );
      }

      const remainingQty = poItem.quantity - (poItem.deliveredQuantity || 0);
      if (acceptedQty > remainingQty + 1e-6) {
        throw ApiError.conflict(
          `Over-receipt rejected for "${poItem.nameSnapshot}": accepted quantity (${acceptedQty}) exceeds remaining unreceived quantity (${remainingQty}).`,
          [],
          'OVER_RECEIPT'
        );
      }

      poItem.deliveredQuantity = Number(((poItem.deliveredQuantity || 0) + acceptedQty).toFixed(3));

      receiptItems.push({
        product: poItem.product || null,
        description: raw.description.trim(),
        orderedQuantity: poItem.quantity,
        receivedQuantity: receivedQty,
        acceptedQuantity: acceptedQty,
        rejectedQuantity: rejectedQty,
        damagedQuantity: damagedQty,
        inspectionNotes: raw.inspectionNotes || '',
      });
    }

    const allFullyDelivered = po.items.every(
      (item) => (item.deliveredQuantity || 0) + 1e-6 >= item.quantity
    );
    const anyAccepted = receiptItems.some((i) => i.acceptedQuantity > 0);
    const anyRejected = receiptItems.some((i) => i.rejectedQuantity > 0);

    const receiptNumber = await generateUniqueIdentifier({
      prefix: 'GRN',
      Model: GoodsReceipt,
      field: 'receiptNumber',
    });

    const receiptStatus =
      !anyAccepted && anyRejected
        ? GOODS_RECEIPT_STATUS.REJECTED
        : allFullyDelivered
          ? GOODS_RECEIPT_STATUS.RECEIVED
          : GOODS_RECEIPT_STATUS.PARTIALLY_RECEIVED;

    const [grn] = await GoodsReceipt.create(
      [
        {
          receiptNumber,
          purchaseOrder: po._id,
          supplier: po.supplier,
          items: receiptItems,
          receiptDate: req.body.receiptDate ? new Date(req.body.receiptDate) : new Date(),
          deliveryNoteNumber: req.body.deliveryNoteNumber || '',
          warehouseLocation,
          receivedBy: req.user._id,
          inspectionSummary: req.body.inspectionSummary || '',
          status: receiptStatus,
          inventoryUpdated: true,
        },
      ],
      { session }
    );

    // Update inventory atomically ONLY for accepted (and logged damaged) quantities
    for (const item of receiptItems) {
      if (item.product && (item.acceptedQuantity > 0 || item.damagedQuantity > 0)) {
        await applyAcceptedReceiptToInventory({
          productId: item.product,
          warehouseLocation,
          acceptedQuantity: item.acceptedQuantity,
          damagedQuantity: item.damagedQuantity,
          referenceId: grn._id,
          receiptNumber: grn.receiptNumber,
          performedBy: req.user._id,
          requestId: req.requestId,
          session,
        });
      }
    }

    const prevPoStatus = po.status;
    if (allFullyDelivered) {
      po.status = PURCHASE_ORDER_STATUS.DELIVERED;
      po.deliveredAt = grn.receiptDate;
    } else if (anyAccepted || po.status === PURCHASE_ORDER_STATUS.PARTIALLY_DELIVERED) {
      po.status = PURCHASE_ORDER_STATUS.PARTIALLY_DELIVERED;
    }

    po.statusHistory.push({
      actor: req.user._id,
      role: req.user.role,
      fromStatus: prevPoStatus,
      toStatus: po.status,
      comments: `Goods receipt ${grn.receiptNumber} recorded (${receiptStatus}).`,
      changedAt: new Date(),
    });
    await po.save({ session });

    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.GOODS_RECEIPT,
      entityType: ENTITY_TYPES.GOODS_RECEIPT,
      entityId: grn._id,
      updatedState: {
        receiptNumber: grn.receiptNumber,
        purchaseOrder: po.orderNumber,
        status: grn.status,
        poStatus: po.status,
      },
      session,
    });

    await notifyRoles({
      roles: [ROLES.FINANCE_OFFICER, ROLES.PROCUREMENT_OFFICER],
      title: `Goods receipt: ${grn.receiptNumber}`,
      message: `${po.orderNumber} updated to "${po.status}" via receipt ${grn.receiptNumber}.`,
      type: allFullyDelivered ? NOTIFICATION_TYPES.DELIVERY_UPDATE : NOTIFICATION_TYPES.ORDER_UPDATE,
      relatedEntityType: ENTITY_TYPES.GOODS_RECEIPT,
      relatedEntityId: grn._id,
      session,
    });

    const responseBody = {
      success: true,
      message: 'Goods receipt recorded and inventory updated successfully.',
      data: {
        goodsReceipt: grn,
        purchaseOrderStatus: po.status,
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
 * GET /api/v1/goods-receipts/:id
 */
export const getGoodsReceiptById = asyncHandler(async (req, res) => {
  const grn = await GoodsReceipt.findById(req.params.id).populate([
    { path: 'purchaseOrder', select: 'orderNumber status department items' },
    { path: 'supplier', select: 'companyName supplierCode' },
    { path: 'receivedBy', select: 'name email role' },
    { path: 'items.product', select: 'name sku category' },
  ]);

  if (!grn) throw ApiError.notFound('Goods receipt not found.');

  if (
    req.user.role === ROLES.MANAGER &&
    String(grn.purchaseOrder?.department) !== req.auth.departmentId
  ) {
    throw ApiError.forbidden('Managers can only view goods receipts for their own department orders.');
  }

  return sendSuccess(res, {
    message: 'Goods receipt retrieved successfully.',
    data: grn,
  });
});
