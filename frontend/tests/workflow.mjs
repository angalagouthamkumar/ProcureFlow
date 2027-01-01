import { isolated } from './isolated.mjs'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const folder = mkdtempSync(join(tmpdir(), 'procureflow-review-'))
console.log(folder)
await isolated(async ({ page: p, base, password, origin }) => {
  const goto = (path) => p.goto(base + path, { waitUntil: 'domcontentloaded' })
  const field = (k) => p.locator('[name="' + k + '"]')
  const button = (name) => p.getByRole('button', { name, exact: true })
  const click = (name) => button(name).first().click()
  const link = (name) => p.getByRole('link', { name, exact: true }).first().click()
  const wait = (t) => p.getByText(t, { exact: true }).first().waitFor()
  const fill = async (o) => {
    for (const [k, v] of Object.entries(o)) await field(k).first().fill(v)
  }
  const violations = []
  async function audit(label) {
    await p.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
    const results = await p.evaluate(async () =>
      (
        await window.axe.run({
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
        })
      ).violations.map((v) => [v.id, v.nodes.length, v.nodes[0].target, v.nodes[0].failureSummary]),
    )
    if (results.length) {
      console.log('axe', label, JSON.stringify(results))
      violations.push(label)
    }
  }
  const shot = async (name) => {
    await p.waitForTimeout(120)
    await p.screenshot({ path: folder + '/' + name + '.png', fullPage: name !== 'drawer', animations: 'disabled' })
  }
  async function sizes(key) {
    if (process.env.QUICK) return
    for (const width of [320, 375, 390, 768, 1024, 1280, 1440, 1920]) {
      await p.setViewportSize({ width, height: 920 })
      await p.waitForTimeout(100)
      const spill = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      if (spill > 0) {
        await shot('overflow')
        console.log(
          await p.evaluate(() =>
            Array.from(document.querySelectorAll('body *'))
              .filter((el) => el.scrollWidth > innerWidth && el.tagName !== 'TD')
              .slice(0, 12)
              .map((el) => [
                el.tagName,
                el.className,
                el.clientWidth,
                el.scrollWidth,
                getComputedStyle(el).overflowX,
              ]),
          ),
        )
      }
      assert.equal(spill, 0, key + width)
      if ([320, 768, 1440].includes(width)) await shot(key + width)
    }
    await p.setViewportSize({ width: 1440, height: 960 })
  }
  async function login(role) {
    await goto('/login')
    await fill({ email: role + '@smartprocure.local', password })
    await click('Log in')
    await p.waitForURL(base + '/app')
    await p.getByRole('button', { name: /Account menu/ }).waitFor()
    await p.locator('.stat').first().waitFor()
    await shot(role)
    console.log('signed in', role)
  }
  async function logout() {
    await p.getByRole('button', { name: /Account menu/ }).click()
    await click('Log out')
    await p.waitForURL('**/login')
    await field('email').waitFor()
  }
  await goto('/')
  await wait('Overview')
  await sizes('home')
  await audit('home')
  await goto('/app')
  await p.waitForURL('**/login')
  await sizes('login')
  await audit('login')
  await fill({ email: 'admin@smartprocure.local', password: password + 'wrong' })
  await click('Log in')
  await wait('Invalid email or password.')
  await shot('error')
  await login('admin')
  await p.reload()
  await p.getByRole('button', { name: /Account menu/ }).waitFor()
  await sizes('overview')
  await audit('dashboard')
  await p.setViewportSize({ width: 375, height: 800 })
  await click('Open navigation')
  await shot('drawer')
  await audit('drawer')
  await p.keyboard.press('Escape')
  await p.getByRole('dialog').waitFor({ state: 'hidden' })
  await button('Open navigation').waitFor()
  assert.equal(
    await p.evaluate(() => document.activeElement.getAttribute('aria-label')),
    'Open navigation',
  )
  await click('Open navigation')
  await p.getByRole('dialog').getByRole('link', { name: 'Products', exact: true }).click()
  await p.waitForURL('**/app/products')
  await p.goBack()
  await p.waitForURL('**/app')
  await p.setViewportSize({ width: 1440, height: 960 })
  await logout()
  const choose = async (k, text) => {
    const f = field(k).first(),
      option = f.locator('option').filter({ hasText: text }).first()
    await option.waitFor({ state: 'attached' })
    await f.selectOption(await option.getAttribute('value'))
  }
  const today = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
  const detail = async (key) => {
    await p.waitForURL(new RegExp('/app/' + key + '/[a-f0-9]{24}$'))
    await p.locator('.facts').first().waitFor()
    return new URL(p.url()).pathname
  }
  async function confirm(title, values = {}, snap) {
    await click(title)
    await fill(values)
    if (snap) {
      await shot(snap)
      await audit(snap)
    }
    const dialog = p.getByRole('dialog')
    await dialog.getByRole('button', { name: title, exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
  }
  const status = async (s) =>
    p
      .locator('.badge')
      .filter({ hasText: new RegExp('^' + s + '$') })
      .first()
      .waitFor()
  async function file(label) {
    const result = p.waitForEvent('download')
    await click(label)
    const d = await result
    assert.equal(await d.failure(), null)
    assert.ok((await (await import('node:fs/promises')).stat(await d.path())).size > 20)
  }
  await login('admin')
  await goto('/app/reports')
  await wait('Download CSV')
  await sizes('emptyReports')
  await p.locator('select').first().selectOption('suppliers')
  await p.locator('tbody').waitFor()
  await sizes('supplierReports')
  await p.locator('.scroll').evaluate((el) => {
    el.scrollLeft = 150
    if (innerWidth < 500 && el.scrollLeft === 0) throw Error('Table cannot scroll')
  })
  await goto('/app/departments/new')
  await fill({ name: 'Testing unit', code: 'TESTING' })
  await click('Create department')
  await detail('departments')
  await goto('/app/users/new')
  await fill({ name: 'Test Operator', email: 'operator@smartprocure.local', password })
  await choose('department', 'Information Technology')
  await click('Create user')
  await detail('users')
  await goto('/app/products/new')
  await fill({
    name: 'Conference speaker',
    sku: 'TEST-SPEAKER',
    category: 'Electronics',
    referenceUnitPricePaise: '1200',
    gstRate: '18',
  })
  await field('unitOfMeasurement').selectOption('unit')
  await click('Create product')
  await detail('products')
  await logout()
  await login('operator')
  assert.equal(await p.locator('nav a[href="/app/users"]').count(), 0)
  assert.equal(await p.locator('nav a[href="/app"][aria-current="page"]').count(), 1)
  await goto('/app/users')
  await wait('Access restricted')
  assert.equal(
    await p.evaluate(
      async (url) =>
        (
          await fetch(url + '/api/v1/users', {
            headers: { Authorization: 'Bearer ' + sessionStorage.getItem('procureflow.session') },
          })
        ).status,
      origin,
    ),
    403,
  )
  async function request(title) {
    await goto('/app/purchase-requests/new')
    await fill({
      title,
      businessJustification: 'Equip the new meeting room.',
      requiredDeliveryDate: today(28),
    })
    await choose('product', 'Conference speaker')
    await fill({ quantity: '2' })
    await wait('₹2,400.00')
    await shot('request')
    if (title.startsWith('Audio for meeting')) {
      await sizes('form')
      await audit('request')
    }
    const submit = button('Save draft')
    const saved = p.waitForResponse(
      (r) => r.url().endsWith('/api/v1/purchase-requests') && r.request().method() === 'POST',
    )
    await submit.click()
    assert.equal((await saved).status(), 201)
    const url = await detail('purchase-requests')
    await confirm('Submit request')
    await status('Pending')
    return url
  }
  const pr = await request('Audio for meeting rooms'),
    reject = await request('Audio for training rooms')
  await logout()
  await login('manager')
  await goto(reject)
  await confirm('Reject request', { reason: 'Duplicate request for equipment' })
  await status('Rejected')
  await goto('/app/approvals')
  await wait('Audio for meeting rooms')
  await shot('approvals')
  await goto(pr)
  await confirm('Approve request', {}, 'approval-dialog')
  await status('Approved')
  await logout()
  await login('procurement')
  async function quote(supplier, price) {
    await goto(pr)
    await link('New quotation')
    await choose('supplier', supplier)
    await fill({
      validUntil: today(30),
      estimatedDeliveryDays: '7',
      unitPricePaise: price,
      gstRate: '18',
    })
    if (supplier === 'Acme') {
      const { buildSimpleReportPdfBuffer } = await import('../../backend/services/reportService.js')
      const pdf = await buildSimpleReportPdfBuffer(
        'Supplier offer',
        [{ header: 'Unit price (INR)', accessor: (row) => row.price }],
        [{ price }],
      )
      await p
        .locator('input[type=file]')
        .setInputFiles({ name: 'offer.pdf', mimeType: 'application/pdf', buffer: pdf })
    }
    await confirm('Submit quotation')
    const saved = await detail('quotations')
    if (supplier === 'Acme') await file('Download PDF')
    return saved
  }
  const offer = await quote('Acme', '1000')
  await quote('Nexus', '1200')
  await goto(offer)
  await link('Compare quotations')
  await wait('Compare quotations')
  await button('Select quotation').first().waitFor()
  await shot('comparison')
  await audit('comparison')
  await sizes('comparison')
  await confirm('Select quotation')
  await status('Selected')
  await link('Create purchase order')
  await fill({ expectedDeliveryDate: today(20) })
  for (const [k, v] of Object.entries({
    line1: '14 Sample Street',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411001',
  })) {
    for (const input of await field(k).all()) await input.fill(v)
  }
  await click('Save draft')
  const po = await detail('purchase-orders')
  await file('Order PDF')
  await confirm('Submit order')
  await status('Pending')
  await confirm('Approve order')
  await status('Approved')
  await confirm('Send order')
  await status('Sent')
  await shot('order')
  await audit('order')
  await sizes('order')
  await logout()
  await login('supplier')
  await goto(po)
  await confirm('Confirm order')
  await status('Confirmed')
  await confirm('Ship order', { carrier: 'Demo Logistics', trackingNumber: 'TRACK-001' })
  await status('Shipped')
  await logout()
  await login('procurement')
  await goto(po)
  await link('Record receipt')
  await fill({ acceptedQuantity: '1' })
  await confirm('Record receipt')
  await detail('goods-receipts')
  await goto(po)
  await status('Partially delivered')
  await link('Record receipt')
  await fill({ acceptedQuantity: '1' })
  await shot('receipt')
  await audit('receipt')
  await confirm('Record receipt')
  await detail('goods-receipts')
  await goto('/app/inventory')
  await wait('Conference speaker')
  assert.equal(await p.locator('tbody td').nth(2).innerText(), '2')
  await link('Conference speaker')
  await detail('inventory')
  await confirm('Adjust stock', { reorderLevel: '3', reason: 'Replenishment threshold review' })
  await status('Low stock')
  await logout()
  await login('finance')
  await goto(po)
  await link('New invoice')
  await fill({ supplierInvoiceNumber: 'UI-001', invoiceDate: today(0), dueDate: today(30) })
  await field('quantity').waitFor()
  await click('Save draft')
  const inv = await detail('invoices')
  await link('Edit')
  await field('supplierInvoiceNumber').fill('UI-001-REV')
  await confirm('Save changes')
  await wait('UI-001-REV')
  await confirm('Submit invoice')
  await status('Submitted')
  await confirm('Run three-way match')
  await status('Matched')
  await shot('matching')
  await audit('match')
  await sizes('match')
  await confirm('Approve invoice')
  await status('Approved')
  async function settle(amount, ref) {
    await goto(inv)
    await link('Record payment')
    await field('paymentMethod').selectOption('neft')
    await fill({ transactionReference: ref, amountPaise: amount })
    await shot('payment')
    await audit('payment')
    await confirm('Record payment')
    await detail('payments')
  }
  await settle('1000', 'UI-PAY-1')
  await goto(inv)
  await wait('₹1,360.00')
  await status('Partially paid')
  await settle('1360', 'UI-PAY-2')
  await goto(inv)
  await status('Paid')
  await logout()
  await login('procurement')
  await goto(po)
  await confirm('Complete order')
  await status('Completed')
  await logout()
  await login('admin')
  await wait('₹2,360.00')
  await shot('metrics')
  await audit('metrics')
  await goto('/app/reports')
  await p.locator('tbody').waitFor()
  await file('Download CSV')
  await file('Download PDF')
  await shot('reports')
  await sizes('reports')
  await audit('reports')
  await goto('/app/audit-logs')
  await p.locator('tbody').waitFor()
  await shot('audit')
  await p.locator('tbody a').first().click()
  await detail('audit-logs')
  await goto('/app/budgets')
  await p.locator('tbody a').first().click()
  await detail('budgets')
  await shot('budget')
  await goto('/app/products')
  await p.getByRole('searchbox').fill('Conference speaker')
  await p.waitForURL('**/app/products?*')
  await wait('Conference speaker')
  await p.locator('tbody a').first().click()
  await detail('products')
  await link('Edit')
  await fill({ description: 'A portable speaker for meetings.' })
  await confirm('Save changes')
  await detail('products')
  await wait('A portable speaker for meetings.')
  await logout()
  await login('operator')
  await goto('/app/notifications')
  await click('Mark all as read')
  await wait('Inbox')
  await p.waitForFunction(() =>
    document
      .querySelector('a[href="/app/notifications"]')
      .getAttribute('aria-label')
      .includes('0 unread'),
  )
  const { generateToken } = await import('../../backend/utils/generateToken.js')
  const { default: User } = await import('../../backend/models/User.js')
  const expired = generateToken(await User.findOne({ email: 'operator@smartprocure.local' }), {
    expiresIn: -1,
  })
  await p.evaluate((value) => sessionStorage.setItem('procureflow.session', value), expired)
  const failure = p.waitForResponse((r) => r.url().endsWith('/auth/me') && r.status() === 401)
  await p.reload()
  assert.equal((await (await failure).json()).code, 'TOKEN_EXPIRED')
  await p.waitForURL('**/login')
  await login('operator')
  await p.evaluate(() => sessionStorage.setItem('procureflow.session', 'invalid'))
  await p.reload()
  await p.waitForURL('**/login')
  assert.deepEqual(violations, [])
  console.log('Complete workflow verified. No axe violations on tested states.')
})
