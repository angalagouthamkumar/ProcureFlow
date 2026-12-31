export default {
  url: 'goods-receipts',
  title: 'Goods receipts',
  single: 'goods receipt',
  read: 'AMPF',
  create: 'AP',
  edit: '',
  columns: ['receiptNumber', 'purchaseOrder', 'supplier', 'warehouseLocation', 'receiptDate', 'status'],
  filters: ['search', 'purchaseOrder', 'supplier'],
  sort: ['receiptNumber', 'receiptDate', 'status', 'createdAt'],
}
