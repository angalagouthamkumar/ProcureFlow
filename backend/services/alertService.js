import Inventory from '../models/Inventory.js';
import PurchaseOrder from '../models/PurchaseOrder.js';
import Quotation from '../models/Quotation.js';
import Invoice from '../models/Invoice.js';
import Budget from '../models/Budget.js';
import PurchaseRequest from '../models/PurchaseRequest.js';
import {
  BUDGET_STATUS,
  ENTITY_TYPES,
  INVENTORY_STOCK_STATUS,
  INVOICE_STATUS,
  NOTIFICATION_TYPES,
  PURCHASE_ORDER_STATUS,
  PURCHASE_REQUEST_STATUS,
  QUOTATION_STATUS,
  ROLES,
} from '../utils/constants.js';
import { notifyRoles } from './notificationService.js';

const DEFAULT_ALERT_DEDUPE_MINUTES = 24 * 60; // 24 hours
const BUDGET_HIGH_UTILIZATION_THRESHOLD = 0.85;
const QUOTATION_EXPIRING_DAYS = 3;

/**
 * Deterministic, on-demand smart monitoring & alert evaluation.
 * Avoids perpetual background timers that cause alert storms or block graceful shutdown.
 * Optionally persists deduplicated in-app notifications when persistNotifications=true.
 */
export async function evaluateSystemAlerts({
  now = new Date(),
  persistNotifications = false,
  budgetThreshold = BUDGET_HIGH_UTILIZATION_THRESHOLD,
} = {}) {
  const expiringCutoff = new Date(now.getTime() + QUOTATION_EXPIRING_DAYS * 24 * 60 * 60 * 1000);

  const [
    lowStockItems,
    overdueOrders,
    expiringQuotations,
    expiredQuotations,
    overdueInvoices,
    activeBudgets,
    pendingApprovalsCount,
  ] = await Promise.all([
    Inventory.find({
      stockStatus: { $in: [INVENTORY_STOCK_STATUS.LOW_STOCK, INVENTORY_STOCK_STATUS.OUT_OF_STOCK] },
    })
      .populate('product', 'name sku')
      .select('product warehouseLocation availableQuantity reorderLevel stockStatus')
      .limit(100)
      .lean(),
    PurchaseOrder.find({
      status: {
        $in: [
          PURCHASE_ORDER_STATUS.SENT,
          PURCHASE_ORDER_STATUS.CONFIRMED,
          PURCHASE_ORDER_STATUS.SHIPPED,
          PURCHASE_ORDER_STATUS.PARTIALLY_DELIVERED,
        ],
      },
      expectedDeliveryDate: { $lt: now },
    })
      .select('orderNumber supplier department expectedDeliveryDate status')
      .limit(100)
      .lean(),
    Quotation.find({
      status: { $in: [QUOTATION_STATUS.SUBMITTED, QUOTATION_STATUS.UNDER_REVIEW, QUOTATION_STATUS.SHORTLISTED] },
      validUntil: { $gte: now, $lte: expiringCutoff },
    })
      .select('quotationNumber purchaseRequest validUntil')
      .limit(100)
      .lean(),
    Quotation.find({
      status: { $in: [QUOTATION_STATUS.SUBMITTED, QUOTATION_STATUS.UNDER_REVIEW, QUOTATION_STATUS.SHORTLISTED] },
      validUntil: { $lt: now },
    })
      .select('quotationNumber purchaseRequest validUntil')
      .limit(100)
      .lean(),
    Invoice.find({
      status: {
        $nin: [INVOICE_STATUS.PAID, INVOICE_STATUS.REJECTED, INVOICE_STATUS.CANCELLED],
      },
      outstandingAmountPaise: { $gt: 0 },
      dueDate: { $lt: now },
    })
      .select('internalInvoiceNumber supplierInvoiceNumber dueDate outstandingAmountPaise')
      .limit(100)
      .lean(),
    Budget.find({ status: BUDGET_STATUS.ACTIVE })
      .populate('department', 'name code')
      .select('name department fiscalPeriod allocatedAmountPaise committedAmountPaise spentAmountPaise')
      .lean(),
    PurchaseRequest.countDocuments({ status: PURCHASE_REQUEST_STATUS.PENDING }),
  ]);

  const highUtilizationBudgets = activeBudgets
    .filter((b) => {
      if (!b.allocatedAmountPaise) return false;
      const utilized = (b.committedAmountPaise || 0) + (b.spentAmountPaise || 0);
      return utilized / b.allocatedAmountPaise >= budgetThreshold;
    })
    .map((b) => ({
      ...b,
      utilizationRatio: Number(
        (((b.committedAmountPaise || 0) + (b.spentAmountPaise || 0)) / b.allocatedAmountPaise).toFixed(4)
      ),
    }));

  if (persistNotifications) {
    for (const item of lowStockItems) {
      await notifyRoles({
        roles: [ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER],
        title: `Low stock alert: ${item.product?.name || 'Product'}`,
        message: `Location ${item.warehouseLocation} has ${item.availableQuantity} available (reorder level: ${item.reorderLevel}).`,
        type: NOTIFICATION_TYPES.LOW_STOCK,
        relatedEntityType: ENTITY_TYPES.INVENTORY,
        relatedEntityId: item._id,
        dedupeWindowMinutes: DEFAULT_ALERT_DEDUPE_MINUTES,
      });
    }

    for (const po of overdueOrders) {
      await notifyRoles({
        roles: [ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER],
        title: `Overdue delivery: ${po.orderNumber}`,
        message: `Purchase order ${po.orderNumber} passed its expected delivery date (${po.expectedDeliveryDate.toISOString().slice(0, 10)}).`,
        type: NOTIFICATION_TYPES.DELIVERY_UPDATE,
        relatedEntityType: ENTITY_TYPES.PURCHASE_ORDER,
        relatedEntityId: po._id,
        dedupeWindowMinutes: DEFAULT_ALERT_DEDUPE_MINUTES,
      });
    }

    for (const inv of overdueInvoices) {
      await notifyRoles({
        roles: [ROLES.ADMIN, ROLES.FINANCE_OFFICER],
        title: `Overdue invoice: ${inv.internalInvoiceNumber}`,
        message: `Invoice ${inv.internalInvoiceNumber} (${inv.supplierInvoiceNumber}) is past due with ${inv.outstandingAmountPaise} paise outstanding.`,
        type: NOTIFICATION_TYPES.INVOICE_UPDATE,
        relatedEntityType: ENTITY_TYPES.INVOICE,
        relatedEntityId: inv._id,
        dedupeWindowMinutes: DEFAULT_ALERT_DEDUPE_MINUTES,
      });
    }

    for (const budget of highUtilizationBudgets) {
      const pct = Math.round(budget.utilizationRatio * 100);
      await notifyRoles({
        roles: [ROLES.ADMIN, ROLES.FINANCE_OFFICER],
        title: `Budget threshold alert: ${budget.name}`,
        message: `Budget "${budget.name}" (${budget.fiscalPeriod}) is at ${pct}% utilization.`,
        type: NOTIFICATION_TYPES.BUDGET_ALERT,
        relatedEntityType: ENTITY_TYPES.BUDGET,
        relatedEntityId: budget._id,
        dedupeWindowMinutes: DEFAULT_ALERT_DEDUPE_MINUTES,
      });
    }
  }

  return {
    evaluatedAt: now.toISOString(),
    mode: 'on_demand_deterministic',
    counts: {
      lowStock: lowStockItems.length,
      overdueDeliveries: overdueOrders.length,
      expiringQuotations: expiringQuotations.length,
      expiredQuotations: expiredQuotations.length,
      overdueInvoices: overdueInvoices.length,
      highUtilizationBudgets: highUtilizationBudgets.length,
      pendingApprovals: pendingApprovalsCount,
    },
    details: {
      lowStockItems,
      overdueOrders,
      expiringQuotations,
      expiredQuotations,
      overdueInvoices,
      highUtilizationBudgets,
    },
  };
}
