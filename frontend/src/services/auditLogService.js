export default {
  url: 'audit-logs',
  title: 'Audit logs',
  single: 'audit log',
  read: 'A',
  create: '',
  edit: '',
  columns: ['action', 'entityType', 'actor', 'entityId', 'actionAt'],
  filters: ['entityType', 'action', 'actor', 'entityId', 'fromDate', 'toDate'],
  sort: ['actionAt', 'action', 'entityType'],
}
