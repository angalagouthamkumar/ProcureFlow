export default {
  url: 'payments',
  title: 'Payments',
  single: 'payment',
  read: 'APF',
  create: 'AF',
  edit: '',
  columns: ['paymentReference', 'invoice', 'supplier', 'amountPaise', 'paymentDate', 'status'],
  filters: ['search', 'supplier', 'purchaseOrder', 'invoice', 'status'],
  sort: ['paymentReference', 'amountPaise', 'paymentDate', 'paymentMethod', 'status', 'createdAt'],
}
