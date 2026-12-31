export default {
  url: 'purchase-orders',
  title: 'Purchase orders',
  single: 'purchase order',
  read: 'AMPFS',
  create: 'AP',
  edit: 'AP',
  columns: [
    'orderNumber',
    'supplier',
    'department',
    'grandTotalPaise',
    'expectedDeliveryDate',
    'status',
  ],
  filters: ['search', 'department', 'supplier', 'status'],
  sort: ['orderNumber', 'grandTotalPaise', 'expectedDeliveryDate', 'status', 'createdAt', 'updatedAt'],
}
