import AuditLog from '../models/AuditLog.js';
import { ApiError, sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AUDIT_ACTION_VALUES, ENTITY_TYPE_VALUES } from '../utils/constants.js';
import { isValidObjectId, parsePagination, parseSort } from '../utils/queryHelpers.js';

const AUDIT_SORT_FIELDS = ['actionAt', 'action', 'entityType'];

/**
 * GET /api/v1/audit-logs (Admin only, read-only)
 */
export const listAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, AUDIT_SORT_FIELDS, { actionAt: -1 });
  const filter = {};

  if (req.query.action) {
    if (!AUDIT_ACTION_VALUES.includes(req.query.action)) {
      throw ApiError.badRequest('Invalid audit action filter.');
    }
    filter.action = req.query.action;
  }

  if (req.query.entityType) {
    if (!ENTITY_TYPE_VALUES.includes(req.query.entityType)) {
      throw ApiError.badRequest('Invalid entityType filter.');
    }
    filter.entityType = req.query.entityType;
  }

  if (req.query.entityId) {
    filter.entityId = String(req.query.entityId).trim();
  }

  if (req.query.actor) {
    if (!isValidObjectId(String(req.query.actor))) {
      throw ApiError.badRequest('Invalid actor ID filter.');
    }
    filter.actor = req.query.actor;
  }

  if (req.query.fromDate || req.query.toDate) {
    filter.actionAt = {};
    if (req.query.fromDate) filter.actionAt.$gte = new Date(String(req.query.fromDate));
    if (req.query.toDate) filter.actionAt.$lte = new Date(String(req.query.toDate));
  }

  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('actor', 'name email role'),
    AuditLog.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Audit logs retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * GET /api/v1/audit-logs/:id (Admin only, read-only)
 */
export const getAuditLogById = asyncHandler(async (req, res) => {
  const log = await AuditLog.findById(req.params.id).populate('actor', 'name email role');
  if (!log) throw ApiError.notFound('Audit log record not found.');

  return sendSuccess(res, {
    message: 'Audit log retrieved successfully.',
    data: log,
  });
});
