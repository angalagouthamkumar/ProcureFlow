import { allowed } from './permissions.js'
export function actions(k, r, u) {
  const s = r.status,
    can = (roles) => allowed(u, roles),
    all = []
  function add(action, title, fields = '', method = 'post') {
    all.push({ action, title, fields, method })
  }
  if (['users', 'suppliers'].includes(k) && can(k === 'users' ? 'A' : 'AP') && r._id !== u.id) {
    add('status', 'Change status', 'status!', 'patch')
    if (k === 'users') add('role', 'Change role', 'role! department supplier', 'patch')
  }
  if (
    ['users', 'departments', 'products', 'suppliers', 'budgets'].includes(k) &&
    can({ users: 'A', departments: 'A', budgets: 'AF' }[k] || 'AP') &&
    r._id !== u.id &&
    r.isActive !== false &&
    !['closed', 'inactive'].includes(s)
  )
    add('', k === 'budgets' ? 'Close budget' : 'Deactivate', '', 'delete')
  if (k === 'products' && can('AP') && !r.isActive) add('status', 'Activate', 'isActive', 'patch')
  if (k === 'purchase-requests') {
    const mine = (r.requestedBy?._id || r.requestedBy) === u.id
    if (s === 'draft' && (mine || can('A')) && can('AEMP')) add('submit', 'Submit request')
    if (!mine && s === 'pending' && can('AM')) {
      add('approve', 'Approve request', 'budgetId comments')
      add('reject', 'Reject request', 'reason!')
    }
    if (can('AEMP') && (mine || can('AM')) && ['draft', 'pending', 'approved'].includes(s))
      add('cancel', 'Cancel request', 'reason')
  }
  if (k === 'quotations') {
    const valid = new Date(r.validUntil) > new Date()
    if (s === 'draft' && valid && can('APS')) add('submit', 'Submit quotation')
    if (
      can('AP') &&
      valid &&
      (!r.supplier?.status || r.supplier.status === 'active') &&
      (!r.purchaseRequest?.status || r.purchaseRequest.status === 'approved') &&
      ['submitted', 'under_review', 'shortlisted'].includes(s)
    )
      add('select', 'Select quotation')
    if (can('AP') && !['selected', 'rejected', 'withdrawn'].includes(s))
      add('reject', 'Reject quotation', 'reason')
  }
  if (k === 'purchase-orders') {
    const next = {
      draft: ['AP', 'submit', 'Submit order'],
      pending: ['APF', 'approve', 'Approve order'],
      approved: ['AP', 'send', 'Send order'],
      sent: ['AS', 'confirm', 'Confirm order'],
      confirmed: ['AS', 'ship', 'Ship order', 'carrier! trackingNumber! estimatedArrivalDate notes'],
      partially_delivered: ['AP', 'complete', 'Complete order', 'exceptionReason!'],
      delivered: ['AP', 'complete', 'Complete order'],
    }[s]
    if (next && can(next[0])) add(next[1], next[2], next[3])
    if (can('AP') && ['draft', 'pending', 'approved', 'sent', 'confirmed'].includes(s))
      add('cancel', 'Cancel order', 'reason')
  }
  if (k === 'inventory' && can('AP')) add('adjust', 'Adjust stock', 'quantityDelta reorderLevel reason!')
  if (k === 'invoices') {
    if (can('AFS') && ['draft', 'discrepancy'].includes(s)) add('submit', 'Submit invoice')
    if (can('AF') && !['paid', 'partially_paid', 'cancelled', 'rejected'].includes(s)) {
      if (s === 'matched' && ['matched', 'override_approved'].includes(r.threeWayMatchStatus))
        add('approve', 'Approve invoice')
      if (s !== 'approved')
        add('match', 'Run three-way match', s === 'discrepancy' ? 'override overrideReason' : '')
      add('reject', 'Reject invoice', 'reason!')
    }
  }
  if (k === 'payments' && can('AF') && s === 'completed') add('reverse', 'Reverse payment', 'reason!')
  return all
}
