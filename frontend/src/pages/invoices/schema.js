export default {
  fields:
    'purchaseOrder! supplierInvoiceNumber! invoiceDate! dueDate! currency shippingChargesPaise document',
  omit: 'purchaseOrder currency',
  lines: 'description! quantity! unitPricePaise! discountPaise gstRate',
  statuses:
    'draft submitted under_review matched discrepancy approved partially_paid paid rejected cancelled',
}
