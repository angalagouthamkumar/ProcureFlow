export default {
  url: 'departments',
  title: 'Departments',
  single: 'department',
  read: 'AEMPF',
  create: 'A',
  edit: 'A',
  columns: ['name', 'code', 'manager', 'isActive'],
  filters: ['search', 'isActive'],
  sort: ['name', 'code', 'isActive', 'createdAt', 'updatedAt'],
}
