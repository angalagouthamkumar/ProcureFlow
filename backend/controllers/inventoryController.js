import Inventory from '../models/Inventory.js';
import StockMovement from '../models/StockMovement.js';
import { ApiError, sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  AUDIT_ACTIONS,
  ENTITY_TYPES,
  INVENTORY_STOCK_STATUS,
  INVENTORY_STOCK_STATUS_VALUES,
} from '../utils/constants.js';
import {
  buildSafeRegex,
  isValidObjectId,
  parsePagination,
  parseSort,
} from '../utils/queryHelpers.js';
import { runInTransaction } from '../utils/transaction.js';
import { adjustInventoryStock } from '../services/inventoryService.js';
import { recordAuditEvent } from '../services/auditService.js';

const INVENTORY_SORT_FIELDS = [
  'warehouseLocation',
  'availableQuantity',
  'reservedQuantity',
  'reorderLevel',
  'stockStatus',
  'lastStockUpdateAt',
  'createdAt',
];

/**
 * GET /api/v1/inventory
 */
export const listInventory = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, INVENTORY_SORT_FIELDS, { lastStockUpdateAt: -1 });
  const filter = {};

  if (req.query.product) {
    if (!isValidObjectId(String(req.query.product))) {
      throw ApiError.badRequest('Invalid product filter ID.');
    }
    filter.product = req.query.product;
  }

  if (req.query.warehouseLocation) {
    filter.warehouseLocation = String(req.query.warehouseLocation).trim().toUpperCase();
  }

  if (req.query.stockStatus) {
    if (!INVENTORY_STOCK_STATUS_VALUES.includes(req.query.stockStatus)) {
      throw ApiError.badRequest('Invalid stockStatus filter.');
    }
    filter.stockStatus = req.query.stockStatus;
  }

  const searchRegex = buildSafeRegex(req.query.search);
  if (searchRegex) {
    filter.warehouseLocation = searchRegex;
  }

  const [items, total] = await Promise.all([
    Inventory.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('product', 'name sku category unitOfMeasurement referenceUnitPricePaise reorderLevel isActive'),
    Inventory.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Inventory records retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * GET /api/v1/inventory/low-stock
 */
export const listLowStockInventory = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {
    stockStatus: {
      $in: [INVENTORY_STOCK_STATUS.LOW_STOCK, INVENTORY_STOCK_STATUS.OUT_OF_STOCK],
    },
  };

  if (req.query.warehouseLocation) {
    filter.warehouseLocation = String(req.query.warehouseLocation).trim().toUpperCase();
  }

  const [items, total] = await Promise.all([
    Inventory.find(filter)
      .sort({ availableQuantity: 1 })
      .skip(skip)
      .limit(limit)
      .populate('product', 'name sku category unitOfMeasurement preferredSuppliers'),
    Inventory.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Low-stock inventory records retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * GET /api/v1/inventory/:id
 */
export const getInventoryById = asyncHandler(async (req, res) => {
  const inventory = await Inventory.findById(req.params.id).populate(
    'product',
    'name sku category unitOfMeasurement referenceUnitPricePaise reorderLevel isActive'
  );
  if (!inventory) throw ApiError.notFound('Inventory record not found.');

  const recentMovements = await StockMovement.find({ inventory: inventory._id })
    .sort({ createdAt: -1 })
    .limit(25)
    .populate('performedBy', 'name email role');

  return sendSuccess(res, {
    message: 'Inventory record retrieved successfully.',
    data: { inventory, recentMovements },
  });
});

/**
 * POST /api/v1/inventory/:id/adjust
 */
export const adjustInventory = asyncHandler(async (req, res) => {
  const result = await runInTransaction(async (session) => {
    const adjusted = await adjustInventoryStock({
      inventoryId: req.params.id,
      quantityDelta: req.body.quantityDelta ?? 0,
      reorderLevel: req.body.reorderLevel,
      reason: req.body.reason,
      performedBy: req.user._id,
      requestId: req.requestId,
      session,
    });

    await recordAuditEvent({
      req,
      action: AUDIT_ACTIONS.INVENTORY_ADJUST,
      entityType: ENTITY_TYPES.INVENTORY,
      entityId: adjusted.inventory._id,
      previousState: { availableQuantity: adjusted.movement.previousAvailable },
      updatedState: {
        availableQuantity: adjusted.inventory.availableQuantity,
        reorderLevel: adjusted.inventory.reorderLevel,
        stockStatus: adjusted.inventory.stockStatus,
      },
      metadata: { reason: req.body.reason, quantityDelta: req.body.quantityDelta ?? 0 },
      session,
    });

    return adjusted;
  });

  return sendSuccess(res, {
    message: 'Inventory adjusted successfully.',
    data: result,
  });
});
