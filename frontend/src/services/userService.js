export default {
  url: 'users',
  title: 'Users',
  single: 'user',
  read: 'A',
  create: 'A',
  edit: 'A',
  columns: ['name', 'email', 'role', 'department', 'status'],
  filters: ['search', 'role', 'status', 'department'],
  sort: ['name', 'email', 'role', 'status', 'createdAt', 'updatedAt', 'lastLoginAt'],
}
