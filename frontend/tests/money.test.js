import { test } from 'node:test'
import assert from 'node:assert/strict'
import { money, decimal, toPaise, estimate } from '../src/utils/formatCurrency.js'
import { actions } from '../src/utils/actions.js'
import { canReport, editable } from '../src/utils/permissions.js'
test('Indian grouping and zero', () => {
  assert.equal(money(12500000), '₹1,25,000.00')
  assert.equal(money(0), '₹0.00')
  assert.equal(money(7525050), '₹75,250.50')
})
test('missing amounts remain unknown', () => {
  for (const v of [NaN, undefined, null, '0']) assert.equal(money(v), '—')
})
test('decimal conversion is exact up to safe limit', () => {
  for (const v of [1, 10, 10000, 9007199254740991]) assert.equal(toPaise(decimal(v)), v)
})
test('reject invalid input', () => {
  for (const s of ['', '1.001', '1e2', '-5', '100,100', null, '90071992547409.92'])
    assert.throws(() => toPaise(s))
})
test('quantity rounds half up', () => {
  assert.equal(estimate('1.005', '1.00'), 101)
  assert.throws(() => estimate('1.0001', '2'))
})
test('manager cannot approve own request or open finance reports', () => {
  const u = { role: 'manager', id: 'a' }
  assert.equal(canReport(u, 'payments'), false)
  assert.ok(
    !actions('purchase-requests', { requestedBy: 'a', status: 'pending' }, u).some(
      (x) => x.action === 'approve',
    ),
  )
})
test('only eligible invoices can be approved', () => {
  for (const status of ['discrepancy', 'draft', 'submitted', 'approved', 'paid'])
    assert.ok(
      !actions('invoices', { status }, { role: 'finance_officer' }).some((x) => x.action === 'approve'),
    )
})
test('supplier quotation editing restricted to drafts', () =>
  assert.equal(editable('quotations', { status: 'submitted' }, { role: 'supplier' }), false))
