import Product from '../models/Product.js';
import Supplier from '../models/Supplier.js';
import { ApiError, sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AUDIT_ACTIONS, DEFAULT_CURRENCY, ENTITY_TYPES } from '../utils/constants.js';
import {
  buildSafeRegex,
  isValidObjectId,
  parsePagination,
  parseSort,
  pickAllowedFields,
} from '../utils/queryHelpers.js';
import { recordAuditEvent } from '../services/auditService.js';
import { updateProductAllowedFields } from '../validators/productValidator.js';

const PRODUCT_SORT_FIELDS = [
  'name',
  'sku',
  'category',
  'referenceUnitPricePaise',
  'gstRate',
  'reorderLevel',
  'isActive',
  'createdAt',
  'updatedAt',
];

async function validatePreferredSuppliers(supplierIds) {
  if (!Array.isArray(supplierIds) || supplierIds.length === 0) return [];
  const uniqueIds = [...new Set(supplierIds.map((id) => String(id)))];
  const existingCount = await Supplier.countDocuments({ _id: { $in: uniqueIds } });
  if (existingCount !== uniqueIds.length) {
    throw ApiError.badRequest('One or more preferred suppliers do not exist.');
  }
  return uniqueIds;
}

/**
 * GET /api/v1/products
 */
export const listProducts = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, PRODUCT_SORT_FIELDS, { name: 1 });

  const filter = {};

  if (req.query.isActive !== undefined) {
    if (req.query.isActive === 'true') filter.isActive = true;
    else if (req.query.isActive === 'false') filter.isActive = false;
    else throw ApiError.badRequest('isActive filter must be "true" or "false".');
  }

  if (req.query.category) {
    filter.category = String(req.query.category).trim().toLowerCase();
  }

  if (req.query.supplier) {
    if (!isValidObjectId(String(req.query.supplier))) {
      throw ApiError.badRequest('Invalid supplier filter ID.');
    }
    filter.preferredSuppliers = req.query.supplier;
  }

  const searchRegex = buildSafeRegex(req.query.search);
  if (searchRegex) {
    filter.$or = [
      { name: searchRegex },
      { sku: searchRegex },
      { description: searchRegex },
      { category: searchRegex },
      { hsnSacCode: searchRegex },
    ];
  }

  const [items, total] = await Promise.all([
    Product.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('preferredSuppliers', 'companyName supplierCode status rating'),
    Product.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Products retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * POST /api/v1/products
 */
export const createProduct = asyncHandler(async (req, res) => {
  const sku = req.body.sku.trim().toUpperCase();
  const duplicateSku = await Product.exists({ sku });
  if (duplicateSku) {
    throw ApiError.conflict(`Product SKU "${sku}" already exists.`, [
      { field: 'sku', message: 'Product SKU must be unique.' },
    ]);
  }

  const preferredSuppliers = await validatePreferredSuppliers(req.body.preferredSuppliers || []);

  const product = await Product.create({
    name: req.body.name.trim(),
    sku,
    description: req.body.description || '',
    category: req.body.category.trim().toLowerCase(),
    unitOfMeasurement: req.body.unitOfMeasurement,
    referenceUnitPricePaise: req.body.referenceUnitPricePaise,
    currency: (req.body.currency || DEFAULT_CURRENCY).toUpperCase(),
    gstRate: req.body.gstRate ?? 18,
    hsnSacCode: req.body.hsnSacCode || '',
    preferredSuppliers,
    reorderLevel: req.body.reorderLevel ?? 0,
    isActive: req.body.isActive ?? true,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });

  const populated = await Product.findById(product._id).populate(
    'preferredSuppliers',
    'companyName supplierCode status rating'
  );

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.CREATE,
    entityType: ENTITY_TYPES.PRODUCT,
    entityId: product._id,
    updatedState: populated,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Product created successfully.',
    data: populated,
  });
});

/**
 * GET /api/v1/products/:id
 */
export const getProductById = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id).populate(
    'preferredSuppliers',
    'companyName supplierCode status rating'
  );

  if (!product) {
    throw ApiError.notFound('Product not found.');
  }

  return sendSuccess(res, {
    message: 'Product retrieved successfully.',
    data: product,
  });
});

/**
 * PATCH /api/v1/products/:id
 */
export const updateProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    throw ApiError.notFound('Product not found.');
  }

  const previousState = product.toObject();
  const updates = pickAllowedFields(req.body, updateProductAllowedFields);

  if (Object.prototype.hasOwnProperty.call(updates, 'sku')) {
    const normalizedSku = updates.sku.trim().toUpperCase();
    if (normalizedSku !== product.sku) {
      const exists = await Product.exists({ sku: normalizedSku, _id: { $ne: product._id } });
      if (exists) {
        throw ApiError.conflict(`Product SKU "${normalizedSku}" already exists.`, [
          { field: 'sku', message: 'Product SKU must be unique.' },
        ]);
      }
    }
    product.sku = normalizedSku;
  }

  if (Object.prototype.hasOwnProperty.call(updates, 'preferredSuppliers')) {
    product.preferredSuppliers = await validatePreferredSuppliers(updates.preferredSuppliers);
  }

  for (const [key, value] of Object.entries(updates)) {
    if (key === 'sku' || key === 'preferredSuppliers') continue;
    product[key] = value;
  }

  product.updatedBy = req.user._id;
  await product.save();

  const populated = await Product.findById(product._id).populate(
    'preferredSuppliers',
    'companyName supplierCode status rating'
  );

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: ENTITY_TYPES.PRODUCT,
    entityId: product._id,
    previousState,
    updatedState: populated,
  });

  return sendSuccess(res, {
    message: 'Product updated successfully.',
    data: populated,
  });
});

/**
 * PATCH /api/v1/products/:id/status
 */
export const updateProductStatus = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    throw ApiError.notFound('Product not found.');
  }

  const previousState = { isActive: product.isActive };
  product.isActive = req.body.isActive;
  product.updatedBy = req.user._id;
  await product.save();

  await recordAuditEvent({
    req,
    action: product.isActive ? AUDIT_ACTIONS.ACTIVATE : AUDIT_ACTIONS.DEACTIVATE,
    entityType: ENTITY_TYPES.PRODUCT,
    entityId: product._id,
    previousState,
    updatedState: { isActive: product.isActive },
  });

  return sendSuccess(res, {
    message: `Product ${product.isActive ? 'activated' : 'deactivated'} successfully.`,
    data: product,
  });
});

/**
 * DELETE /api/v1/products/:id
 * Performs safe deactivation to preserve historical procurement data integrity.
 */
export const deleteProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    throw ApiError.notFound('Product not found.');
  }

  const previousState = { isActive: product.isActive };
  product.isActive = false;
  product.updatedBy = req.user._id;
  await product.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.DEACTIVATE,
    entityType: ENTITY_TYPES.PRODUCT,
    entityId: product._id,
    previousState,
    updatedState: { isActive: false },
    metadata: { via: 'DELETE /products/:id' },
  });

  return sendSuccess(res, {
    message: 'Product deactivated safely to preserve historical records.',
    data: product,
  });
});
