export default {
  url: 'suppliers',
  title: 'Suppliers',
  single: 'supplier',
  read: 'APFS',
  create: 'AP',
  edit: 'APS',
  columns: ['companyName', 'supplierCode', 'contactPerson', 'rating', 'status'],
  filters: ['search', 'category', 'country', 'status'],
  sort: [
    'companyName',
    'supplierCode',
    'rating',
    'estimatedLeadTimeDays',
    'status',
    'createdAt',
    'updatedAt',
  ],
}
