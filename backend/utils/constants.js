export const API_PREFIX = '/api/v1';

export const ROLES = Object.freeze({
  ADMIN: 'admin',
  EMPLOYEE: 'employee',
  MANAGER: 'manager',
  PROCUREMENT_OFFICER: 'procurement_officer',
  SUPPLIER: 'supplier',
  FINANCE_OFFICER: 'finance_officer',
});

export const ROLE_VALUES = Object.freeze(Object.values(ROLES));

export const USER_STATUS = Object.freeze({
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  SUSPENDED: 'suspended',
});

export const USER_STATUS_VALUES = Object.freeze(Object.values(USER_STATUS));

export const SUPPLIER_STATUS = Object.freeze({
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  SUSPENDED: 'suspended',
});

export const SUPPLIER_STATUS_VALUES = Object.freeze(Object.values(SUPPLIER_STATUS));

export const PURCHASE_REQUEST_STATUS = Object.freeze({
  DRAFT: 'draft',
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  ORDERED: 'ordered',
  CANCELLED: 'cancelled',
});

export const PURCHASE_REQUEST_STATUS_VALUES = Object.freeze(Object.values(PURCHASE_REQUEST_STATUS));

export const PURCHASE_REQUEST_PRIORITY = Object.freeze({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  URGENT: 'urgent',
});

export const PURCHASE_REQUEST_PRIORITY_VALUES = Object.freeze(
  Object.values(PURCHASE_REQUEST_PRIORITY)
);

export const QUOTATION_STATUS = Object.freeze({
  DRAFT: 'draft',
  SUBMITTED: 'submitted',
  UNDER_REVIEW: 'under_review',
  SHORTLISTED: 'shortlisted',
  SELECTED: 'selected',
  REJECTED: 'rejected',
  EXPIRED: 'expired',
  WITHDRAWN: 'withdrawn',
});

export const QUOTATION_STATUS_VALUES = Object.freeze(Object.values(QUOTATION_STATUS));

export const PURCHASE_ORDER_STATUS = Object.freeze({
  DRAFT: 'draft',
  PENDING: 'pending',
  APPROVED: 'approved',
  SENT: 'sent',
  CONFIRMED: 'confirmed',
  SHIPPED: 'shipped',
  PARTIALLY_DELIVERED: 'partially_delivered',
  DELIVERED: 'delivered',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
});

export const PURCHASE_ORDER_STATUS_VALUES = Object.freeze(Object.values(PURCHASE_ORDER_STATUS));

export const GOODS_RECEIPT_STATUS = Object.freeze({
  DRAFT: 'draft',
  PARTIALLY_RECEIVED: 'partially_received',
  RECEIVED: 'received',
  INSPECTED: 'inspected',
  REJECTED: 'rejected',
});

export const GOODS_RECEIPT_STATUS_VALUES = Object.freeze(Object.values(GOODS_RECEIPT_STATUS));

export const INVENTORY_STOCK_STATUS = Object.freeze({
  IN_STOCK: 'in_stock',
  LOW_STOCK: 'low_stock',
  OUT_OF_STOCK: 'out_of_stock',
  DISCONTINUED: 'discontinued',
});

export const INVENTORY_STOCK_STATUS_VALUES = Object.freeze(Object.values(INVENTORY_STOCK_STATUS));

export const INVOICE_STATUS = Object.freeze({
  DRAFT: 'draft',
  SUBMITTED: 'submitted',
  UNDER_REVIEW: 'under_review',
  MATCHED: 'matched',
  DISCREPANCY: 'discrepancy',
  APPROVED: 'approved',
  PARTIALLY_PAID: 'partially_paid',
  PAID: 'paid',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
});

export const INVOICE_STATUS_VALUES = Object.freeze(Object.values(INVOICE_STATUS));

export const THREE_WAY_MATCH_STATUS = Object.freeze({
  PENDING: 'pending',
  MATCHED: 'matched',
  MISMATCH_QUANTITY: 'mismatch_quantity',
  MISMATCH_PRICE: 'mismatch_price',
  MISMATCH_BOTH: 'mismatch_both',
  MISSING_RECEIPT: 'missing_receipt',
  OVERRIDE_APPROVED: 'override_approved',
});

export const THREE_WAY_MATCH_STATUS_VALUES = Object.freeze(Object.values(THREE_WAY_MATCH_STATUS));

export const PAYMENT_STATUS = Object.freeze({
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  REVERSED: 'reversed',
});

export const PAYMENT_STATUS_VALUES = Object.freeze(Object.values(PAYMENT_STATUS));

export const PAYMENT_METHODS = Object.freeze({
  BANK_TRANSFER: 'bank_transfer',
  NEFT: 'neft',
  RTGS: 'rtgs',
  IMPS: 'imps',
  UPI: 'upi',
  CHEQUE: 'cheque',
  CORPORATE_CARD: 'corporate_card',
  OTHER: 'other',
});

export const PAYMENT_METHOD_VALUES = Object.freeze(Object.values(PAYMENT_METHODS));

export const BUDGET_STATUS = Object.freeze({
  DRAFT: 'draft',
  ACTIVE: 'active',
  FROZEN: 'frozen',
  CLOSED: 'closed',
  EXPIRED: 'expired',
});

export const BUDGET_STATUS_VALUES = Object.freeze(Object.values(BUDGET_STATUS));

export const NOTIFICATION_TYPES = Object.freeze({
  INFO: 'info',
  WARNING: 'warning',
  ACTION_REQUIRED: 'action_required',
  APPROVAL: 'approval',
  REJECTION: 'rejection',
  ORDER_UPDATE: 'order_update',
  DELIVERY_UPDATE: 'delivery_update',
  INVOICE_UPDATE: 'invoice_update',
  PAYMENT_UPDATE: 'payment_update',
  BUDGET_ALERT: 'budget_alert',
  LOW_STOCK: 'low_stock',
  SYSTEM: 'system',
});

export const NOTIFICATION_TYPE_VALUES = Object.freeze(Object.values(NOTIFICATION_TYPES));

export const SUPPORTED_CURRENCIES = Object.freeze(['INR', 'USD', 'EUR', 'GBP']);

export const DEFAULT_CURRENCY = 'INR';

export const UNITS_OF_MEASUREMENT = Object.freeze([
  'unit',
  'piece',
  'box',
  'pack',
  'set',
  'pair',
  'kg',
  'gram',
  'litre',
  'ml',
  'meter',
  'sqm',
  'roll',
  'pallet',
  'hour',
  'day',
  'license',
  'service',
]);

export const PAYMENT_TERMS = Object.freeze([
  'advance',
  'cod',
  'net_7',
  'net_15',
  'net_30',
  'net_45',
  'net_60',
  'net_90',
]);

export const VALID_GST_RATES = Object.freeze([0, 0.25, 3, 5, 12, 18, 28]);

export const ENTITY_TYPES = Object.freeze({
  USER: 'User',
  DEPARTMENT: 'Department',
  SUPPLIER: 'Supplier',
  PRODUCT: 'Product',
  PURCHASE_REQUEST: 'PurchaseRequest',
  QUOTATION: 'Quotation',
  PURCHASE_ORDER: 'PurchaseOrder',
  GOODS_RECEIPT: 'GoodsReceipt',
  INVENTORY: 'Inventory',
  STOCK_MOVEMENT: 'StockMovement',
  INVOICE: 'Invoice',
  PAYMENT: 'Payment',
  BUDGET: 'Budget',
  NOTIFICATION: 'Notification',
  AUDIT_LOG: 'AuditLog',
});

export const ENTITY_TYPE_VALUES = Object.freeze(Object.values(ENTITY_TYPES));

export const STOCK_MOVEMENT_TYPES = Object.freeze({
  RECEIPT: 'receipt',
  ADJUSTMENT_IN: 'adjustment_in',
  ADJUSTMENT_OUT: 'adjustment_out',
  DAMAGED: 'damaged',
  REVERSAL: 'reversal',
});

export const STOCK_MOVEMENT_TYPE_VALUES = Object.freeze(Object.values(STOCK_MOVEMENT_TYPES));

export const AUDIT_ACTIONS = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  DEACTIVATE: 'deactivate',
  ACTIVATE: 'activate',
  SUSPEND: 'suspend',
  STATUS_CHANGE: 'status_change',
  ROLE_CHANGE: 'role_change',
  LOGIN_SUCCESS: 'login_success',
  LOGIN_FAILED: 'login_failed',
  PASSWORD_CHANGE: 'password_change',
  REGISTER: 'register',
  SUBMIT: 'submit',
  APPROVE: 'approve',
  REJECT: 'reject',
  CANCEL: 'cancel',
  SELECT: 'select',
  SEND: 'send',
  CONFIRM: 'confirm',
  SHIP: 'ship',
  DELIVER: 'deliver',
  COMPLETE: 'complete',
  GOODS_RECEIPT: 'goods_receipt',
  INVENTORY_ADJUST: 'inventory_adjust',
  MATCH: 'match',
  OVERRIDE_MATCH: 'override_match',
  PAYMENT_RECORD: 'payment_record',
  PAYMENT_REVERSE: 'payment_reverse',
  BUDGET_RESERVE: 'budget_reserve',
  BUDGET_RELEASE: 'budget_release',
  BUDGET_SPEND: 'budget_spend',
  ALERT_GENERATED: 'alert_generated',
});

export const AUDIT_ACTION_VALUES = Object.freeze(Object.values(AUDIT_ACTIONS));

export const REGEX_PATTERNS = Object.freeze({
  // Indian GSTIN: 2 digits + 5 uppercase letters + 4 digits + 1 uppercase letter + 1 alphanumeric + Z + 1 alphanumeric
  GSTIN: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/,
  // Indian PAN: 5 uppercase letters + 4 digits + 1 uppercase letter
  PAN: /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/,
  // HSN/SAC: 4, 6, or 8 digits
  HSN_SAC: /^[0-9]{4}([0-9]{2}){0,2}$/,
  // Department / Supplier / SKU code
  CODE: /^[A-Z0-9][A-Z0-9_-]{1,29}$/,
  // Phone (flexible international format)
  PHONE: /^\+?[0-9\s\-()]{7,20}$/,
  // Fiscal period e.g. FY2026-27 or 2026-Q1 or 2026-04
  FISCAL_PERIOD: /^(FY\d{4}-\d{2}|\d{4}-Q[1-4]|\d{4}-(0[1-9]|1[0-2])|\d{4})$/,
});

/**
 * Centralized authorization matrix documenting capabilities across Phase 1 and Phase 2.
 * Phase 1 enforces master data, user, department, supplier, product, budget, and auth rules.
 */
export const PERMISSION_MATRIX = Object.freeze({
  users: Object.freeze({
    manage: Object.freeze([ROLES.ADMIN]),
    read: Object.freeze([ROLES.ADMIN]),
  }),
  departments: Object.freeze({
    manage: Object.freeze([ROLES.ADMIN]),
    read: Object.freeze([
      ROLES.ADMIN,
      ROLES.EMPLOYEE,
      ROLES.MANAGER,
      ROLES.PROCUREMENT_OFFICER,
      ROLES.FINANCE_OFFICER,
    ]),
  }),
  suppliers: Object.freeze({
    manage: Object.freeze([ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER]),
    read: Object.freeze([ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER, ROLES.FINANCE_OFFICER]),
    readOwn: Object.freeze([ROLES.SUPPLIER]),
    updateOwn: Object.freeze([ROLES.SUPPLIER]),
  }),
  products: Object.freeze({
    manage: Object.freeze([ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER]),
    read: Object.freeze([
      ROLES.ADMIN,
      ROLES.EMPLOYEE,
      ROLES.MANAGER,
      ROLES.PROCUREMENT_OFFICER,
      ROLES.FINANCE_OFFICER,
    ]),
  }),
  budgets: Object.freeze({
    manage: Object.freeze([ROLES.ADMIN, ROLES.FINANCE_OFFICER]),
    readAll: Object.freeze([ROLES.ADMIN, ROLES.FINANCE_OFFICER, ROLES.PROCUREMENT_OFFICER]),
    readDepartment: Object.freeze([ROLES.MANAGER]),
  }),
  purchaseRequests: Object.freeze({
    create: Object.freeze([
      ROLES.ADMIN,
      ROLES.EMPLOYEE,
      ROLES.MANAGER,
      ROLES.PROCUREMENT_OFFICER,
    ]),
    read: Object.freeze([
      ROLES.ADMIN,
      ROLES.EMPLOYEE,
      ROLES.MANAGER,
      ROLES.PROCUREMENT_OFFICER,
      ROLES.FINANCE_OFFICER,
    ]),
    approveDepartment: Object.freeze([ROLES.ADMIN, ROLES.MANAGER]),
  }),
  quotations: Object.freeze({
    create: Object.freeze([ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER, ROLES.SUPPLIER]),
    read: Object.freeze([
      ROLES.ADMIN,
      ROLES.PROCUREMENT_OFFICER,
      ROLES.FINANCE_OFFICER,
      ROLES.MANAGER,
      ROLES.SUPPLIER,
    ]),
    manage: Object.freeze([ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER]),
  }),
  purchaseOrders: Object.freeze({
    manage: Object.freeze([ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER]),
    approve: Object.freeze([ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER, ROLES.FINANCE_OFFICER]),
    read: Object.freeze([
      ROLES.ADMIN,
      ROLES.PROCUREMENT_OFFICER,
      ROLES.FINANCE_OFFICER,
      ROLES.MANAGER,
    ]),
    readAssigned: Object.freeze([ROLES.SUPPLIER]),
  }),
  goodsReceipts: Object.freeze({
    manage: Object.freeze([ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER]),
    read: Object.freeze([
      ROLES.ADMIN,
      ROLES.PROCUREMENT_OFFICER,
      ROLES.FINANCE_OFFICER,
      ROLES.MANAGER,
    ]),
  }),
  inventory: Object.freeze({
    read: Object.freeze([
      ROLES.ADMIN,
      ROLES.PROCUREMENT_OFFICER,
      ROLES.FINANCE_OFFICER,
      ROLES.MANAGER,
      ROLES.EMPLOYEE,
    ]),
    adjust: Object.freeze([ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER]),
  }),
  invoices: Object.freeze({
    create: Object.freeze([ROLES.ADMIN, ROLES.FINANCE_OFFICER, ROLES.SUPPLIER]),
    manage: Object.freeze([ROLES.ADMIN, ROLES.FINANCE_OFFICER]),
    read: Object.freeze([
      ROLES.ADMIN,
      ROLES.FINANCE_OFFICER,
      ROLES.PROCUREMENT_OFFICER,
      ROLES.SUPPLIER,
    ]),
    manageOwn: Object.freeze([ROLES.SUPPLIER]),
  }),
  payments: Object.freeze({
    manage: Object.freeze([ROLES.ADMIN, ROLES.FINANCE_OFFICER]),
    read: Object.freeze([ROLES.ADMIN, ROLES.FINANCE_OFFICER, ROLES.PROCUREMENT_OFFICER]),
  }),
  reports: Object.freeze({
    read: Object.freeze([
      ROLES.ADMIN,
      ROLES.FINANCE_OFFICER,
      ROLES.PROCUREMENT_OFFICER,
      ROLES.MANAGER,
    ]),
  }),
  dashboard: Object.freeze({
    read: Object.freeze([
      ROLES.ADMIN,
      ROLES.EMPLOYEE,
      ROLES.MANAGER,
      ROLES.PROCUREMENT_OFFICER,
      ROLES.FINANCE_OFFICER,
      ROLES.SUPPLIER,
    ]),
  }),
  auditLogs: Object.freeze({
    read: Object.freeze([ROLES.ADMIN]),
  }),
});
