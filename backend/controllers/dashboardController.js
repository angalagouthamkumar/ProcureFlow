import mongoose from 'mongoose';
import PurchaseRequest from '../models/PurchaseRequest.js';
import PurchaseOrder from '../models/PurchaseOrder.js';
import Supplier from '../models/Supplier.js';
import Product from '../models/Product.js';
import Inventory from '../models/Inventory.js';
import Budget from '../models/Budget.js';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import AuditLog from '../models/AuditLog.js';
import { ApiError, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  BUDGET_STATUS,
  INVENTORY_STOCK_STATUS,
  INVOICE_STATUS,
  PAYMENT_STATUS,
  PURCHASE_ORDER_STATUS,
  PURCHASE_REQUEST_STATUS,
  ROLES,
  SUPPLIER_STATUS,
} from '../utils/constants.js';
import { evaluateSystemAlerts } from '../services/alertService.js';

function parseDateRange(query, field = 'createdAt') {
  const range = {};
  if (query.fromDate) {
    const from = new Date(String(query.fromDate));
    if (Number.isNaN(from.getTime())) throw ApiError.badRequest('Invalid fromDate query parameter.');
    range.$gte = from;
  }
  if (query.toDate) {
    const to = new Date(String(query.toDate));
    if (Number.isNaN(to.getTime())) throw ApiError.badRequest('Invalid toDate query parameter.');
    range.$lte = to;
  }
  return Object.keys(range).length > 0 ? { [field]: range } : {};
}

// Counts span all currencies. Only add like-denominated monetary values.
function sumInr(field) {
  return { $sum: { $cond: [{ $eq: ['$currency', 'INR'] }, field, 0] } };
}

function buildRoleFilters(auth) {
  const prFilter = {};
  const poFilter = {};
  const budgetFilter = { status: BUDGET_STATUS.ACTIVE };
  const invoiceFilter = {};
  const paymentFilter = {};

  if (auth.role === ROLES.EMPLOYEE) {
    prFilter.requestedBy = new mongoose.Types.ObjectId(auth.userId);
    poFilter._id = null; // employees don't aggregate org POs
    budgetFilter._id = null;
    invoiceFilter._id = null;
    paymentFilter._id = null;
  } else if (auth.role === ROLES.MANAGER) {
    const deptId = auth.departmentId ? new mongoose.Types.ObjectId(auth.departmentId) : null;
    prFilter.department = deptId;
    poFilter.department = deptId;
    budgetFilter.department = deptId;
    invoiceFilter._id = null;
    paymentFilter._id = null;
  } else if (auth.role === ROLES.SUPPLIER) {
    const supId = auth.supplierId ? new mongoose.Types.ObjectId(auth.supplierId) : null;
    prFilter._id = null;
    poFilter.supplier = supId;
    poFilter.$and = [{ status: { $nin: [PURCHASE_ORDER_STATUS.DRAFT, PURCHASE_ORDER_STATUS.PENDING] } }];
    budgetFilter._id = null;
    invoiceFilter.supplier = supId;
    paymentFilter.supplier = supId;
  }

  return { prFilter, poFilter, budgetFilter, invoiceFilter, paymentFilter };
}

/**
 * GET /api/v1/dashboard/summary
 */
export const getDashboardSummary = asyncHandler(async (req, res) => {
  const { prFilter, poFilter, budgetFilter, invoiceFilter, paymentFilter } = buildRoleFilters(req.auth);
  const createdRange = parseDateRange(req.query, 'createdAt');
  const now = new Date();

  const [
    totalPurchaseRequests,
    pendingApprovals,
    totalPurchaseOrders,
    activePurchaseOrders,
    completedPurchaseOrders,
    delayedOrders,
    activeSuppliers,
    totalProducts,
    lowStockProducts,
    budgetAgg,
    invoiceAgg,
    pendingInvoices,
    paymentAgg,
  ] = await Promise.all([
    PurchaseRequest.countDocuments({ ...prFilter, ...createdRange }),
    PurchaseRequest.countDocuments({ ...prFilter, status: PURCHASE_REQUEST_STATUS.PENDING }),
    PurchaseOrder.countDocuments({ ...poFilter, ...createdRange }),
    PurchaseOrder.countDocuments({
      ...poFilter,
      status: {
        $in: [
          PURCHASE_ORDER_STATUS.APPROVED,
          PURCHASE_ORDER_STATUS.SENT,
          PURCHASE_ORDER_STATUS.CONFIRMED,
          PURCHASE_ORDER_STATUS.SHIPPED,
          PURCHASE_ORDER_STATUS.PARTIALLY_DELIVERED,
        ],
      },
    }),
    PurchaseOrder.countDocuments({ ...poFilter, status: PURCHASE_ORDER_STATUS.COMPLETED }),
    PurchaseOrder.countDocuments({
      ...poFilter,
      status: {
        $in: [
          PURCHASE_ORDER_STATUS.SENT,
          PURCHASE_ORDER_STATUS.CONFIRMED,
          PURCHASE_ORDER_STATUS.SHIPPED,
          PURCHASE_ORDER_STATUS.PARTIALLY_DELIVERED,
        ],
      },
      expectedDeliveryDate: { $lt: now },
    }),
    [ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER, ROLES.FINANCE_OFFICER].includes(req.user.role)
      ? Supplier.countDocuments({ status: SUPPLIER_STATUS.ACTIVE })
      : Promise.resolve(0),
    req.user.role !== ROLES.SUPPLIER ? Product.countDocuments({ isActive: true }) : Promise.resolve(0),
    [ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER, ROLES.FINANCE_OFFICER, ROLES.MANAGER].includes(req.user.role)
      ? Inventory.countDocuments({
          stockStatus: { $in: [INVENTORY_STOCK_STATUS.LOW_STOCK, INVENTORY_STOCK_STATUS.OUT_OF_STOCK] },
        })
      : Promise.resolve(0),
    Budget.aggregate([
      { $match: budgetFilter },
      {
        $group: {
          _id: null,
          allocatedAmountPaise: sumInr('$allocatedAmountPaise'),
          committedAmountPaise: sumInr('$committedAmountPaise'),
          spentAmountPaise: sumInr('$spentAmountPaise'),
        },
      },
    ]),
    Invoice.aggregate([
      {
        $match: {
          ...invoiceFilter,
          ...createdRange,
          status: { $nin: [INVOICE_STATUS.REJECTED, INVOICE_STATUS.CANCELLED] },
        },
      },
      {
        $group: {
          _id: null,
          totalInvoicedPaise: sumInr('$grandTotalPaise'),
          outstandingAmountPaise: sumInr('$outstandingAmountPaise'),
        },
      },
    ]),
    Invoice.countDocuments({
      ...invoiceFilter,
      status: {
        $in: [
          INVOICE_STATUS.SUBMITTED,
          INVOICE_STATUS.UNDER_REVIEW,
          INVOICE_STATUS.DISCREPANCY,
          INVOICE_STATUS.MATCHED,
          INVOICE_STATUS.APPROVED,
          INVOICE_STATUS.PARTIALLY_PAID,
        ],
      },
    }),
    Payment.aggregate([
      {
        $match: {
          ...paymentFilter,
          ...parseDateRange(req.query, 'paymentDate'),
          status: PAYMENT_STATUS.COMPLETED,
        },
      },
      {
        $group: {
          _id: null,
          recordedPaymentsCount: { $sum: 1 },
          actualExpenditurePaise: sumInr('$amountPaise'),
        },
      },
    ]),
  ]);

  const b = budgetAgg[0] || { allocatedAmountPaise: 0, committedAmountPaise: 0, spentAmountPaise: 0 };
  const inv = invoiceAgg[0] || { totalInvoicedPaise: 0, outstandingAmountPaise: 0 };
  const pay = paymentAgg[0] || { recordedPaymentsCount: 0, actualExpenditurePaise: 0 };

  return sendSuccess(res, {
    message: 'Dashboard summary retrieved successfully.',
    data: {
      unit: 'paise',
      currency: 'INR',
      timestampSemantics: 'purchaseRequests/purchaseOrders/invoices by createdAt; payments by paymentDate',
      purchaseRequests: {
        total: totalPurchaseRequests,
        pendingApprovals,
      },
      purchaseOrders: {
        total: totalPurchaseOrders,
        active: activePurchaseOrders,
        completed: completedPurchaseOrders,
        delayed: delayedOrders,
      },
      catalog: {
        activeSuppliers,
        activeProducts: totalProducts,
        lowStockProducts,
      },
      budgets: {
        allocatedAmountPaise: b.allocatedAmountPaise,
        committedAmountPaise: b.committedAmountPaise,
        spentAmountPaise: b.spentAmountPaise,
        remainingAmountPaise: Math.max(0, b.allocatedAmountPaise - b.committedAmountPaise - b.spentAmountPaise),
      },
      finance: {
        pendingInvoices,
        totalInvoicedPaise: inv.totalInvoicedPaise,
        outstandingInvoiceAmountPaise: inv.outstandingAmountPaise,
        recordedPaymentsCount: pay.recordedPaymentsCount,
        actualPaidExpenditurePaise: pay.actualExpenditurePaise,
      },
    },
  });
});

/**
 * GET /api/v1/dashboard/spending
 * Monthly procurement trend separating PO value from actual paid expenditure.
 */
export const getMonthlySpending = asyncHandler(async (req, res) => {
  const { poFilter, paymentFilter } = buildRoleFilters(req.auth);
  const poRange = parseDateRange(req.query, 'createdAt');
  const payRange = parseDateRange(req.query, 'paymentDate');

  const [poMonthly, payMonthly] = await Promise.all([
    PurchaseOrder.aggregate([
      {
        $match: {
          ...poFilter,
          ...poRange,
          status: { $nin: [PURCHASE_ORDER_STATUS.DRAFT, PURCHASE_ORDER_STATUS.CANCELLED] },
        },
      },
      {
        $group: {
          _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
          orderCount: { $sum: 1 },
          orderedValuePaise: sumInr('$grandTotalPaise'),
        },
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ]),
    Payment.aggregate([
      {
        $match: {
          ...paymentFilter,
          ...payRange,
          status: PAYMENT_STATUS.COMPLETED,
        },
      },
      {
        $group: {
          _id: { year: { $year: '$paymentDate' }, month: { $month: '$paymentDate' } },
          paymentCount: { $sum: 1 },
          paidExpenditurePaise: sumInr('$amountPaise'),
        },
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ]),
  ]);

  const bucketMap = new Map();
  for (const row of poMonthly) {
    const key = `${row._id.year}-${String(row._id.month).padStart(2, '0')}`;
    bucketMap.set(key, {
      period: key,
      orderCount: row.orderCount,
      orderedValuePaise: row.orderedValuePaise,
      paymentCount: 0,
      paidExpenditurePaise: 0,
    });
  }
  for (const row of payMonthly) {
    const key = `${row._id.year}-${String(row._id.month).padStart(2, '0')}`;
    const entry = bucketMap.get(key) || {
      period: key,
      orderCount: 0,
      orderedValuePaise: 0,
      paymentCount: 0,
      paidExpenditurePaise: 0,
    };
    entry.paymentCount = row.paymentCount;
    entry.paidExpenditurePaise = row.paidExpenditurePaise;
    bucketMap.set(key, entry);
  }

  const series = Array.from(bucketMap.values()).sort((a, b) => a.period.localeCompare(b.period));

  return sendSuccess(res, {
    message: 'Monthly spending trend retrieved successfully.',
    data: { unit: 'paise', series },
  });
});

/**
 * GET /api/v1/dashboard/order-status
 */
export const getOrderStatusDistribution = asyncHandler(async (req, res) => {
  const { poFilter } = buildRoleFilters(req.auth);
  const createdRange = parseDateRange(req.query, 'createdAt');

  const distribution = await PurchaseOrder.aggregate([
    { $match: { ...poFilter, ...createdRange } },
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },
        totalValuePaise: sumInr('$grandTotalPaise'),
      },
    },
    { $sort: { count: -1 } },
  ]);

  return sendSuccess(res, {
    message: 'Order status distribution retrieved successfully.',
    data: {
      unit: 'paise',
      statuses: distribution.map((d) => ({
        status: d._id,
        count: d.count,
        totalValuePaise: d.totalValuePaise,
      })),
    },
  });
});

/**
 * GET /api/v1/dashboard/recent-activity
 */
export const getRecentActivity = asyncHandler(async (req, res) => {
  const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query.limit || '15'), 10) || 15));

  if (req.user.role === ROLES.ADMIN) {
    const logs = await AuditLog.find({})
      .sort({ actionAt: -1 })
      .limit(limit)
      .populate('actor', 'name email role')
      .select('actor actorRole action entityType entityId actionAt');
    return sendSuccess(res, {
      message: 'Recent activity retrieved successfully.',
      data: logs,
    });
  }

  // Non-admins see their own scoped recent audit entries only
  const logs = await AuditLog.find({ actor: req.user._id })
    .sort({ actionAt: -1 })
    .limit(limit)
    .select('action entityType entityId actionAt');

  return sendSuccess(res, {
    message: 'Recent activity retrieved successfully.',
    data: logs,
  });
});

/**
 * GET /api/v1/dashboard/supplier-performance
 */
export const getSupplierPerformance = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === ROLES.SUPPLIER) {
    if (!req.auth.supplierId) return sendSuccess(res, { message: 'Supplier performance.', data: [] });
    filter._id = new mongoose.Types.ObjectId(req.auth.supplierId);
  } else if (![ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER, ROLES.FINANCE_OFFICER].includes(req.user.role)) {
    throw ApiError.forbidden('You do not have permission to view supplier performance metrics.');
  }

  const suppliers = await Supplier.find(filter)
    .sort({ completedOrders: -1, rating: -1 })
    .limit(20)
    .select('companyName supplierCode rating status totalOrders completedOrders delayedOrders estimatedLeadTimeDays')
    .lean();

  const metrics = suppliers.map((s) => ({
    id: s._id,
    companyName: s.companyName,
    supplierCode: s.supplierCode,
    status: s.status,
    rating: s.rating,
    estimatedLeadTimeDays: s.estimatedLeadTimeDays,
    totalOrders: s.totalOrders,
    completedOrders: s.completedOrders,
    delayedOrders: s.delayedOrders,
    onTimeRatePercent:
      s.completedOrders > 0
        ? Number((((s.completedOrders - s.delayedOrders) / s.completedOrders) * 100).toFixed(2))
        : null,
    completionRatePercent:
      s.totalOrders > 0
        ? Number(((s.completedOrders / s.totalOrders) * 100).toFixed(2))
        : null,
  }));

  return sendSuccess(res, {
    message: 'Supplier performance metrics retrieved successfully.',
    data: metrics,
  });
});

/**
 * GET /api/v1/dashboard/department-spending
 */
export const getDepartmentSpending = asyncHandler(async (req, res) => {
  if (![ROLES.ADMIN, ROLES.FINANCE_OFFICER, ROLES.PROCUREMENT_OFFICER, ROLES.MANAGER].includes(req.user.role)) {
    throw ApiError.forbidden('You do not have permission to view department spending.');
  }

  const match = { status: BUDGET_STATUS.ACTIVE };
  if (req.user.role === ROLES.MANAGER) {
    if (!req.auth.departmentId) return sendSuccess(res, { message: 'Department spending.', data: [] });
    match.department = new mongoose.Types.ObjectId(req.auth.departmentId);
  }

  const rows = await Budget.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$department',
        allocatedAmountPaise: sumInr('$allocatedAmountPaise'),
        committedAmountPaise: sumInr('$committedAmountPaise'),
        spentAmountPaise: sumInr('$spentAmountPaise'),
      },
    },
    {
      $lookup: {
        from: 'departments',
        localField: '_id',
        foreignField: '_id',
        as: 'department',
      },
    },
    { $unwind: { path: '$department', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        departmentId: '$_id',
        departmentName: '$department.name',
        departmentCode: '$department.code',
        allocatedAmountPaise: 1,
        committedAmountPaise: 1,
        spentAmountPaise: 1,
        remainingAmountPaise: {
          $max: [0, { $subtract: ['$allocatedAmountPaise', { $add: ['$committedAmountPaise', '$spentAmountPaise'] }] }],
        },
      },
    },
    { $sort: { spentAmountPaise: -1, committedAmountPaise: -1 } },
  ]);

  return sendSuccess(res, {
    message: 'Department spending retrieved successfully.',
    data: { unit: 'paise', departments: rows },
  });
});

/**
 * GET /api/v1/dashboard/alerts
 */
export const getSmartAlerts = asyncHandler(async (req, res) => {
  if (![ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER, ROLES.FINANCE_OFFICER].includes(req.user.role)) {
    throw ApiError.forbidden('You do not have permission to run system alert evaluation.');
  }
  const persist = req.query.persist === 'true';
  const alerts = await evaluateSystemAlerts({ persistNotifications: persist });
  return sendSuccess(res, {
    message: 'System alerts evaluated successfully.',
    data: alerts,
  });
});
