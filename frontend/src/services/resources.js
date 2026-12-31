import user from './userService'
import department from './departmentService'
import supplier from './supplierService'
import product from './productService'
import purchaseRequest from './purchaseRequestService'
import quotation from './quotationService'
import purchaseOrder from './purchaseOrderService'
import goodsReceipt from './goodsReceiptService'
import inventory from './inventoryService'
import invoice from './invoiceService'
import payment from './paymentService'
import budget from './budgetService'
import notification from './notificationService'
import auditLog from './auditLogService'
import dashboard from './dashboardService'
import report from './reportService'
export const modules = Object.fromEntries(
  [
    user,
    department,
    supplier,
    product,
    purchaseRequest,
    quotation,
    purchaseOrder,
    goodsReceipt,
    inventory,
    invoice,
    payment,
    budget,
    notification,
    auditLog,
    dashboard,
    report,
  ].map((m) => [m.url, m]),
)
modules.approvals = {
  ...purchaseRequest,
  url: 'purchase-requests/pending-approvals',
  read: 'AM',
  title: 'Approvals',
  filters: ['department'],
  create: '',
  edit: '',
}
modules.settings = { ...dashboard, title: 'Settings' }
modules['low-stock'] = {
  ...inventory,
  url: 'inventory/low-stock',
  title: 'Low stock',
  filters: ['warehouseLocation'],
  sort: [],
}
export const reportTypes = {
  'purchase-requests': purchaseRequest,
  'purchase-orders': purchaseOrder,
  suppliers: supplier,
  spending: { ...budget, title: 'Department spending' },
  inventory,
  budgets: budget,
  invoices: invoice,
  payments: payment,
}
