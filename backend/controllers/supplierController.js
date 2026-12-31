import Supplier from '../models/Supplier.js';
import { ApiError, sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  AUDIT_ACTIONS,
  ENTITY_TYPES,
  ROLES,
  SUPPLIER_STATUS,
  SUPPLIER_STATUS_VALUES,
} from '../utils/constants.js';
import {
  buildSafeRegex,
  findUnexpectedFields,
  parsePagination,
  parseSort,
  pickAllowedFields,
} from '../utils/queryHelpers.js';
import { generateUniqueIdentifier } from '../utils/generateOrderNumber.js';
import { recordAuditEvent } from '../services/auditService.js';
import { canAccessSupplier } from '../middleware/roleMiddleware.js';
import {
  updateSupplierAdminAllowedFields,
  updateSupplierSelfAllowedFields,
} from '../validators/supplierValidator.js';

const SUPPLIER_SORT_FIELDS = [
  'companyName',
  'supplierCode',
  'rating',
  'estimatedLeadTimeDays',
  'status',
  'createdAt',
  'updatedAt',
];

function sanitizeAddress(address) {
  if (!address || typeof address !== 'object') return undefined;
  return pickAllowedFields(address, ['line1', 'line2', 'city', 'state', 'postalCode']);
}

/**
 * GET /api/v1/suppliers
 * Admin / Procurement / Finance see all suppliers; Supplier accounts see only their own profile.
 */
export const listSuppliers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, SUPPLIER_SORT_FIELDS, { companyName: 1 });

  const filter = {};

  if (req.user.role === ROLES.SUPPLIER) {
    if (!req.auth.supplierId) {
      return sendPaginated(res, {
        message: 'No supplier profile linked to this account.',
        items: [],
        page,
        limit,
        total: 0,
      });
    }
    filter._id = req.auth.supplierId;
  }

  if (req.query.status) {
    if (!SUPPLIER_STATUS_VALUES.includes(req.query.status)) {
      throw ApiError.badRequest('Invalid supplier status filter.');
    }
    filter.status = req.query.status;
  }

  if (req.query.category) {
    filter.categories = String(req.query.category).trim().toLowerCase();
  }

  if (req.query.country) {
    filter.country = buildSafeRegex(String(req.query.country));
  }

  const searchRegex = buildSafeRegex(req.query.search);
  if (searchRegex) {
    filter.$or = [
      { companyName: searchRegex },
      { supplierCode: searchRegex },
      { contactPerson: searchRegex },
      { email: searchRegex },
      { categories: searchRegex },
    ];
  }

  const [items, total] = await Promise.all([
    Supplier.find(filter).sort(sort).skip(skip).limit(limit),
    Supplier.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Suppliers retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * POST /api/v1/suppliers
 */
export const createSupplier = asyncHandler(async (req, res) => {
  const email = req.body.email.trim().toLowerCase();
  const duplicateEmail = await Supplier.exists({ email });
  if (duplicateEmail) {
    throw ApiError.conflict('A supplier with this email already exists.', [
      { field: 'email', message: 'Supplier email must be unique.' },
    ]);
  }

  const supplierCode = req.body.supplierCode
    ? req.body.supplierCode.trim().toUpperCase()
    : await generateUniqueIdentifier({
        prefix: 'SUP',
        Model: Supplier,
        field: 'supplierCode',
      });

  const duplicateCode = await Supplier.exists({ supplierCode });
  if (duplicateCode) {
    throw ApiError.conflict(`Supplier code "${supplierCode}" already exists.`, [
      { field: 'supplierCode', message: 'Supplier code must be unique.' },
    ]);
  }

  const supplier = await Supplier.create({
    supplierCode,
    companyName: req.body.companyName.trim(),
    contactPerson: req.body.contactPerson.trim(),
    email,
    phone: req.body.phone.trim(),
    website: req.body.website || '',
    address: sanitizeAddress(req.body.address) || {},
    country: req.body.country?.trim() || 'India',
    gstin: req.body.gstin ? req.body.gstin.trim().toUpperCase() : undefined,
    pan: req.body.pan ? req.body.pan.trim().toUpperCase() : undefined,
    categories: req.body.categories || [],
    paymentTerms: req.body.paymentTerms || 'net_30',
    estimatedLeadTimeDays: req.body.estimatedLeadTimeDays ?? 7,
    rating: req.body.rating ?? 0,
    status: SUPPLIER_STATUS.ACTIVE,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.CREATE,
    entityType: ENTITY_TYPES.SUPPLIER,
    entityId: supplier._id,
    updatedState: supplier,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Supplier created successfully.',
    data: supplier,
  });
});

/**
 * GET /api/v1/suppliers/:id
 */
export const getSupplierById = asyncHandler(async (req, res) => {
  if (!canAccessSupplier(req.auth, req.params.id)) {
    throw ApiError.forbidden('You do not have permission to view this supplier profile.');
  }

  const supplier = await Supplier.findById(req.params.id);
  if (!supplier) {
    throw ApiError.notFound('Supplier not found.');
  }

  return sendSuccess(res, {
    message: 'Supplier retrieved successfully.',
    data: supplier,
  });
});

/**
 * PATCH /api/v1/suppliers/:id
 * Admin/Procurement may update master fields (excluding performance counters and status).
 * Supplier users may update only their own limited contact/profile fields.
 */
export const updateSupplier = asyncHandler(async (req, res) => {
  const isManagerRole = [ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER].includes(req.user.role);
  const isOwnSupplier =
    req.user.role === ROLES.SUPPLIER &&
    req.auth.supplierId &&
    req.auth.supplierId === req.params.id;

  if (!isManagerRole && !isOwnSupplier) {
    throw ApiError.forbidden('You do not have permission to update this supplier profile.');
  }

  const allowedFields = isManagerRole
    ? updateSupplierAdminAllowedFields
    : updateSupplierSelfAllowedFields;

  const unexpected = findUnexpectedFields(req.body, allowedFields);
  if (unexpected.length > 0) {
    throw ApiError.badRequest(
      'Request body contains disallowed or read-only fields.',
      unexpected.map((field) => ({
        field,
        message: `Field "${field}" cannot be updated by your role on this endpoint.`,
      })),
      'UNEXPECTED_FIELDS'
    );
  }

  const supplier = await Supplier.findById(req.params.id);
  if (!supplier) {
    throw ApiError.notFound('Supplier not found.');
  }

  const previousState = supplier.toObject();
  const updates = pickAllowedFields(req.body, allowedFields);

  for (const [key, value] of Object.entries(updates)) {
    if (key === 'address') {
      const cleanAddress = sanitizeAddress(value);
      if (cleanAddress) {
        supplier.address = { ...(supplier.address?.toObject?.() || supplier.address || {}), ...cleanAddress };
      }
    } else if (key === 'gstin' || key === 'pan') {
      supplier[key] = value ? String(value).trim().toUpperCase() : undefined;
    } else {
      supplier[key] = value;
    }
  }

  supplier.updatedBy = req.user._id;
  await supplier.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: ENTITY_TYPES.SUPPLIER,
    entityId: supplier._id,
    previousState,
    updatedState: supplier,
  });

  return sendSuccess(res, {
    message: 'Supplier updated successfully.',
    data: supplier,
  });
});

/**
 * PATCH /api/v1/suppliers/:id/status
 */
export const updateSupplierStatus = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findById(req.params.id);
  if (!supplier) {
    throw ApiError.notFound('Supplier not found.');
  }

  const previousState = { status: supplier.status };
  supplier.status = req.body.status;
  supplier.updatedBy = req.user._id;
  await supplier.save();

  await recordAuditEvent({
    req,
    action:
      supplier.status === SUPPLIER_STATUS.ACTIVE
        ? AUDIT_ACTIONS.ACTIVATE
        : supplier.status === SUPPLIER_STATUS.SUSPENDED
          ? AUDIT_ACTIONS.SUSPEND
          : AUDIT_ACTIONS.DEACTIVATE,
    entityType: ENTITY_TYPES.SUPPLIER,
    entityId: supplier._id,
    previousState,
    updatedState: { status: supplier.status },
  });

  return sendSuccess(res, {
    message: `Supplier status updated to ${supplier.status}.`,
    data: supplier,
  });
});

/**
 * DELETE /api/v1/suppliers/:id
 * Performs safe deactivation to preserve historical purchasing relationships.
 */
export const deleteSupplier = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findById(req.params.id);
  if (!supplier) {
    throw ApiError.notFound('Supplier not found.');
  }

  const previousState = { status: supplier.status };
  supplier.status = SUPPLIER_STATUS.INACTIVE;
  supplier.updatedBy = req.user._id;
  await supplier.save();

  await recordAuditEvent({
    req,
    action: AUDIT_ACTIONS.DEACTIVATE,
    entityType: ENTITY_TYPES.SUPPLIER,
    entityId: supplier._id,
    previousState,
    updatedState: { status: supplier.status },
    metadata: { via: 'DELETE /suppliers/:id' },
  });

  return sendSuccess(res, {
    message: 'Supplier deactivated safely to preserve historical purchasing records.',
    data: supplier,
  });
});
