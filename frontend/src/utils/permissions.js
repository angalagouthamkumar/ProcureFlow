export const codes = {
  admin: 'A',
  employee: 'E',
  manager: 'M',
  procurement_officer: 'P',
  finance_officer: 'F',
  supplier: 'S',
}
export const allowed = (user, roles) => !!user && !!roles?.includes(codes[user.role])
export function editable(key, row, user) {
  const owner = (row.requestedBy?._id || row.requestedBy) === user.id
  switch (key) {
    case 'purchase-requests':
      return row.status === 'draft' && (owner || allowed(user, 'A'))
    case 'purchase-orders':
      return row.status === 'draft'
    case 'quotations':
      return allowed(user, 'S')
        ? row.status === 'draft'
        : !['selected', 'rejected', 'withdrawn'].includes(row.status)
    case 'invoices':
      return allowed(user, 'S')
        ? ['draft', 'discrepancy'].includes(row.status)
        : !['approved', 'paid', 'partially_paid', 'cancelled'].includes(row.status)
    default:
      return true
  }
}
export const canReport = (u, k) =>
  allowed(u, 'APF') ||
  (allowed(u, 'M') &&
    (['inventory'].includes(k) ||
      (!!u.department && ['purchase-requests', 'purchase-orders', 'spending', 'budgets'].includes(k))))
