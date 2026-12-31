import Inventory from '../models/Inventory.js';
import Product from '../models/Product.js';
import StockMovement from '../models/StockMovement.js';
import { ApiError } from '../utils/apiResponse.js';
import {
  ENTITY_TYPES,
  INVENTORY_STOCK_STATUS,
  NOTIFICATION_TYPES,
  ROLES,
  STOCK_MOVEMENT_TYPES,
} from '../utils/constants.js';
import { notifyRoles } from './notificationService.js';

function computeStockStatus(availableQuantity, reorderLevel, currentStatus) {
  if (currentStatus === INVENTORY_STOCK_STATUS.DISCONTINUED) {
    return INVENTORY_STOCK_STATUS.DISCONTINUED;
  }
  if (availableQuantity <= 0) return INVENTORY_STOCK_STATUS.OUT_OF_STOCK;
  if (availableQuantity <= reorderLevel) return INVENTORY_STOCK_STATUS.LOW_STOCK;
  return INVENTORY_STOCK_STATUS.IN_STOCK;
}

/**
 * Atomically applies accepted (and optionally damaged) receipt quantities to Inventory
 * within an active MongoDB transaction, and appends immutable StockMovement entries.
 * Rejected quantities are NEVER added to available stock.
 */
export async function applyAcceptedReceiptToInventory({
  productId,
  warehouseLocation = 'MAIN',
  acceptedQuantity = 0,
  damagedQuantity = 0,
  referenceId,
  receiptNumber,
  performedBy,
  requestId = null,
  session,
}) {
  if (!productId || (acceptedQuantity <= 0 && damagedQuantity <= 0)) {
    return null;
  }

  const normalizedLoc = String(warehouseLocation || 'MAIN').trim().toUpperCase();
  const product = await Product.findById(productId).select('name sku reorderLevel').session(session);
  if (!product) {
    throw ApiError.badRequest('Product referenced in goods receipt does not exist.');
  }

  let inventory = await Inventory.findOne({
    product: productId,
    warehouseLocation: normalizedLoc,
  }).session(session);

  if (!inventory) {
    const initialAvailable = acceptedQuantity;
    const initialDamaged = damagedQuantity;
    const initialStatus = computeStockStatus(initialAvailable, product.reorderLevel || 0);
    const [created] = await Inventory.create(
      [
        {
          product: productId,
          warehouseLocation: normalizedLoc,
          availableQuantity: initialAvailable,
          reservedQuantity: 0,
          damagedQuantity: initialDamaged,
          reorderLevel: product.reorderLevel || 0,
          lastStockUpdateAt: new Date(),
          stockStatus: initialStatus,
          version: 1,
        },
      ],
      { session }
    );
    inventory = created;

    if (acceptedQuantity > 0) {
      await StockMovement.create(
        [
          {
            product: productId,
            inventory: inventory._id,
            warehouseLocation: normalizedLoc,
            type: STOCK_MOVEMENT_TYPES.RECEIPT,
            quantityDelta: acceptedQuantity,
            previousAvailable: 0,
            newAvailable: initialAvailable,
            referenceType: ENTITY_TYPES.GOODS_RECEIPT,
            referenceId,
            reason: `Goods receipt ${receiptNumber || ''}`.trim(),
            performedBy,
            requestId,
          },
        ],
        { session }
      );
    }
  } else {
    const prevAvailable = inventory.availableQuantity || 0;
    const nextAvailable = prevAvailable + acceptedQuantity;
    const nextDamaged = (inventory.damagedQuantity || 0) + damagedQuantity;
    const nextStatus = computeStockStatus(nextAvailable, inventory.reorderLevel, inventory.stockStatus);

    const updated = await Inventory.findOneAndUpdate(
      { _id: inventory._id },
      {
        $inc: {
          availableQuantity: acceptedQuantity,
          damagedQuantity,
          version: 1,
        },
        $set: {
          stockStatus: nextStatus,
          lastStockUpdateAt: new Date(),
        },
      },
      { returnDocument: 'after', session }
    );
    inventory = updated;

    if (acceptedQuantity > 0) {
      await StockMovement.create(
        [
          {
            product: productId,
            inventory: inventory._id,
            warehouseLocation: normalizedLoc,
            type: STOCK_MOVEMENT_TYPES.RECEIPT,
            quantityDelta: acceptedQuantity,
            previousAvailable: prevAvailable,
            newAvailable: updated.availableQuantity,
            referenceType: ENTITY_TYPES.GOODS_RECEIPT,
            referenceId,
            reason: `Goods receipt ${receiptNumber || ''}`.trim(),
            performedBy,
            requestId,
          },
        ],
        { session }
      );
    }

    if (damagedQuantity > 0) {
      await StockMovement.create(
        [
          {
            product: productId,
            inventory: inventory._id,
            warehouseLocation: normalizedLoc,
            type: STOCK_MOVEMENT_TYPES.DAMAGED,
            quantityDelta: 0,
            previousAvailable: updated.availableQuantity,
            newAvailable: updated.availableQuantity,
            referenceType: ENTITY_TYPES.GOODS_RECEIPT,
            referenceId,
            reason: `Damaged qty (${damagedQuantity}) logged from receipt ${receiptNumber || ''} (total damaged: ${nextDamaged})`.trim(),
            performedBy,
            requestId,
          },
        ],
        { session }
      );
    }
  }

  if (
    [INVENTORY_STOCK_STATUS.LOW_STOCK, INVENTORY_STOCK_STATUS.OUT_OF_STOCK].includes(
      inventory.stockStatus
    )
  ) {
    await notifyRoles({
      roles: [ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER],
      title: `Low stock: ${product.name}`,
      message: `${product.name} (${product.sku}) at ${normalizedLoc} has ${inventory.availableQuantity} available (reorder level: ${inventory.reorderLevel}).`,
      type: NOTIFICATION_TYPES.LOW_STOCK,
      relatedEntityType: ENTITY_TYPES.INVENTORY,
      relatedEntityId: inventory._id,
      dedupeWindowMinutes: 24 * 60,
      session,
    });
  }

  return inventory;
}

/**
 * Concurrency-safe manual stock adjustment with atomic negative-stock protection.
 */
export async function adjustInventoryStock({
  inventoryId,
  quantityDelta,
  reorderLevel,
  reason,
  performedBy,
  requestId = null,
  session,
}) {
  if (typeof quantityDelta !== 'number' || !Number.isFinite(quantityDelta) || quantityDelta === 0) {
    if (reorderLevel === undefined) {
      throw ApiError.badRequest('quantityDelta must be a non-zero number (or provide reorderLevel).');
    }
  }

  const filter = { _id: inventoryId };
  if (quantityDelta < 0) {
    filter.availableQuantity = { $gte: Math.abs(quantityDelta) };
  }

  const current = await Inventory.findById(inventoryId).populate('product', 'name sku').session(session);
  if (!current) {
    throw ApiError.notFound('Inventory record not found.');
  }

  const nextReorder = reorderLevel !== undefined ? reorderLevel : current.reorderLevel;
  const projectedAvailable = current.availableQuantity + (quantityDelta || 0);
  if (projectedAvailable < 0) {
    throw ApiError.conflict('Adjustment rejected: resulting available stock cannot be negative.');
  }

  const nextStatus = computeStockStatus(projectedAvailable, nextReorder, current.stockStatus);

  const updated = await Inventory.findOneAndUpdate(
    filter,
    {
      ...(quantityDelta ? { $inc: { availableQuantity: quantityDelta, version: 1 } } : { $inc: { version: 1 } }),
      $set: {
        reorderLevel: nextReorder,
        stockStatus: nextStatus,
        lastStockUpdateAt: new Date(),
      },
    },
    { returnDocument: 'after', session }
  );

  if (!updated) {
    throw ApiError.conflict('Concurrent stock update prevented negative available quantity. Retry adjustment.');
  }

  const movementType =
    quantityDelta > 0
      ? STOCK_MOVEMENT_TYPES.ADJUSTMENT_IN
      : quantityDelta < 0
        ? STOCK_MOVEMENT_TYPES.ADJUSTMENT_OUT
        : STOCK_MOVEMENT_TYPES.ADJUSTMENT_IN;

  const [movement] = await StockMovement.create(
    [
      {
        product: current.product?._id || current.product,
        inventory: updated._id,
        warehouseLocation: updated.warehouseLocation,
        type: movementType,
        quantityDelta: quantityDelta || 0,
        previousAvailable: current.availableQuantity,
        newAvailable: updated.availableQuantity,
        referenceType: ENTITY_TYPES.INVENTORY,
        referenceId: updated._id,
        reason: reason.trim(),
        performedBy,
        requestId,
      },
    ],
    { session }
  );

  if (
    [INVENTORY_STOCK_STATUS.LOW_STOCK, INVENTORY_STOCK_STATUS.OUT_OF_STOCK].includes(
      updated.stockStatus
    )
  ) {
    await notifyRoles({
      roles: [ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER],
      title: `Low stock: ${current.product?.name || 'Product'}`,
      message: `${current.product?.name || 'Product'} at ${updated.warehouseLocation} has ${updated.availableQuantity} available (reorder level: ${updated.reorderLevel}).`,
      type: NOTIFICATION_TYPES.LOW_STOCK,
      relatedEntityType: ENTITY_TYPES.INVENTORY,
      relatedEntityId: updated._id,
      dedupeWindowMinutes: 24 * 60,
      session,
    });
  }

  return { inventory: updated, movement };
}
