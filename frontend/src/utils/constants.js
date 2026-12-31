import users from '../pages/users/schema'
import departments from '../pages/departments/schema'
import suppliers from '../pages/suppliers/schema'
import products from '../pages/products/schema'
import purchaseRequests from '../pages/purchaseRequests/schema'
import quotations from '../pages/quotations/schema'
import purchaseOrders from '../pages/purchaseOrders/schema'
import goodsReceipts from '../pages/goodsReceipts/schema'
import invoices from '../pages/invoices/schema'
import payments from '../pages/payments/schema'
import budgets from '../pages/budgets/schema'
export const forms = {
  users: users,
  departments: departments,
  suppliers: suppliers,
  products: products,
  'purchase-requests': purchaseRequests,
  quotations: quotations,
  'purchase-orders': purchaseOrders,
  'goods-receipts': goodsReceipts,
  invoices: invoices,
  payments: payments,
  budgets: budgets,
}
export const choices = {
  entityType:
    'User Department Supplier Product PurchaseRequest Quotation PurchaseOrder GoodsReceipt Inventory StockMovement Invoice Payment Budget Notification AuditLog',
  action:
    'create update delete deactivate activate suspend status_change role_change login_success login_failed password_change register submit approve reject cancel select send confirm ship deliver complete goods_receipt inventory_adjust match override_match payment_record payment_reverse budget_reserve budget_release budget_spend alert_generated',
  role: 'admin employee manager procurement_officer finance_officer supplier',
  priority: 'low medium high urgent',
  stockStatus: 'in_stock low_stock out_of_stock discontinued',
  paymentMethod: 'bank_transfer neft rtgs imps upi cheque corporate_card other',
  unitOfMeasurement:
    'unit piece box pack set pair kg gram litre ml meter sqm roll pallet hour day license service',
  paymentTerms: 'advance cod net_7 net_15 net_30 net_45 net_60 net_90',
  currency: 'INR USD EUR GBP',
  type: 'info warning action_required approval rejection order_update delivery_update invoice_update payment_update budget_alert low_stock system',
}
export const refs = {
  department: 'departments',
  manager: 'users',
  supplier: 'suppliers',
  preferredSuppliers: 'suppliers',
  product: 'products',
  purchaseRequest: 'purchase-requests',
  purchaseOrder: 'purchase-orders',
  selectedQuotation: 'quotations',
  invoice: 'invoices',
  budgetId: 'budgets',
  actor: 'users',
}
export const numbers =
  'rating reorderLevel quantity quantityDelta acceptedQuantity receivedQuantity damagedQuantity rejectedQuantity estimatedLeadTimeDays estimatedDeliveryDays gstRate'.split(
    ' ',
  )
export const checks = ['isActive', 'acknowledgeDuplicate', 'override', 'isInterState']
export const dates = /Date$|^validUntil$/
export const names = {
  line1: 'Address line 1',
  line2: 'Address line 2',
  budgetId: 'Budget',
  referenceUnitPricePaise: 'Reference unit price',
  gstRate: 'GST (%)',
  gstin: 'GSTIN',
  paymentDate: 'Payment date',
  amountPaise: 'Payment amount',
  document: 'PDF attachment',
  acknowledgeDuplicate: 'I reviewed possible duplicate requests',
  isActive: 'Active',
  isInterState: 'Interstate supply',
  override: 'Override discrepancies',
  categories: 'Categories (comma-separated)',
  supplierInvoiceNumber: 'Supplier invoice number',
  estimatedDeliveryDays: 'Delivery time (days)',
  quantityDelta: 'Quantity change (+ or −)',
  sku: 'SKU',
  profileImage: 'Profile image URL',
  hsnSacCode: 'HSN / SAC code',
}
export const destination = 'recipientName line1! line2 city! state! postalCode! country gstin'
export const address = 'line1 line2 city state postalCode'
