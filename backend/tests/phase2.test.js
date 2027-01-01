import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import net from 'node:net';
import mongoose from 'mongoose';

const TEST_JWT_SECRET = crypto.randomBytes(48).toString('hex');
const TEST_PW = `Phase2!${crypto.randomBytes(6).toString('hex')}Z9`;

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = TEST_JWT_SECRET;
process.env.JWT_EXPIRES_IN = '1h';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.ALLOW_PUBLIC_REGISTRATION = 'false';
process.env.BCRYPT_SALT_ROUNDS = '4';
process.env.RATE_LIMIT_MAX_REQUESTS = '5000';
process.env.AUTH_RATE_LIMIT_MAX_REQUESTS = '500';

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
    srv.on('error', reject);
  });
}

async function waitForPort(port, host = '127.0.0.1', timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const open = await new Promise((resolve) => {
      const socket = net.connect({ port, host });
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('error', () => {
        socket.destroy();
        resolve(false);
      });
    });
    if (open) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for MongoDB replica set on ${host}:${port}`);
}

async function initReplicaSet(mongoPort) {
  const uri = `mongodb://127.0.0.1:${mongoPort}/admin?directConnection=true`;
  const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 8000 }).asPromise();
  try {
    await conn.db.admin().command({
      replSetInitiate: {
        _id: 'rs0',
        members: [{ _id: 0, host: `127.0.0.1:${mongoPort}` }],
      },
    });
    const start = Date.now();
    while (Date.now() - start < 15000) {
      const hello = await conn.db.admin().command({ hello: 1 });
      if (hello.isWritablePrimary) return;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('Replica set did not elect primary in time.');
  } finally {
    await conn.close();
  }
}

describe('Phase 2 Complete Backend E2E, Transactions, Security & Concurrency Tests', () => {
  let mongodProc = null;
  let dbDir = null;
  let server = null;
  let baseUrl = '';
  let configMod;
  let dbMod;
  let appMod;
  let models = {};
  let recommendationMod;
  let reportServiceMod;
  let calcMod;

  const ctx = {};
  const today = Date.now();
  const dateAfter = (days) => new Date(today + days * 86400000).toISOString().slice(0, 10);

  async function api(method, urlPath, { token, body, headers = {} } = {}) {
    const reqHeaders = { ...headers };
    if (token) reqHeaders.Authorization = `Bearer ${token}`;
    let payload;
    if (body instanceof FormData) {
      payload = body;
    } else if (body !== undefined) {
      reqHeaders['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }

    const res = await fetch(`${baseUrl}${urlPath}`, { method, headers: reqHeaders, body: payload });
    const contentType = res.headers.get('content-type') || '';
    const isBinary = contentType.includes('application/pdf');
    const buffer = isBinary ? Buffer.from(await res.arrayBuffer()) : null;
    const text = isBinary ? '' : await res.text();
    let json = null;
    if (!isBinary) {
      try { json = JSON.parse(text); } catch { json = null; }
    }
    return { status: res.status, headers: res.headers, json, text, buffer };
  }

  async function loginAs(email) {
    const r = await api('POST', '/api/v1/auth/login', { body: { email, password: TEST_PW } });
    assert.equal(r.status, 200, `Login failed for ${email}: ${r.text}`);
    return r.json.data.token;
  }

  before(async () => {
    const mongoPort = await getFreePort();
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-proc-rs-'));

    mongodProc = spawn(
      process.env.MONGOD_BINARY || 'mongod',
      [
        '--replSet', 'rs0',
        '--dbpath', dbDir,
        '--port', String(mongoPort),
        '--bind_ip', '127.0.0.1',
        '--quiet',
        '--logpath', path.join(dbDir, 'mongod.log'),
      ],
      { stdio: 'ignore' }
    );

    await waitForPort(mongoPort);
    await initReplicaSet(mongoPort);

    process.env.MONGO_URI = `mongodb://127.0.0.1:${mongoPort}/smart_procurement_p2?replicaSet=rs0`;

    configMod = await import('../config/env.js');
    configMod.resetConfigCache();
    dbMod = await import('../config/db.js');
    appMod = await import('../app.js');
    recommendationMod = await import('../services/supplierRecommendationService.js');
    reportServiceMod = await import('../services/reportService.js');
    calcMod = await import('../utils/calculateTotals.js');

    const loaded = await Promise.all([
      import('../models/User.js'),
      import('../models/Department.js'),
      import('../models/Supplier.js'),
      import('../models/Product.js'),
      import('../models/PurchaseRequest.js'),
      import('../models/Quotation.js'),
      import('../models/PurchaseOrder.js'),
      import('../models/GoodsReceipt.js'),
      import('../models/Inventory.js'),
      import('../models/StockMovement.js'),
      import('../models/Invoice.js'),
      import('../models/Payment.js'),
      import('../models/Budget.js'),
      import('../models/Notification.js'),
      import('../models/AuditLog.js'),
      import('../models/IdempotencyKey.js'),
    ]);

    const keys = [
      'User', 'Department', 'Supplier', 'Product', 'PurchaseRequest', 'Quotation',
      'PurchaseOrder', 'GoodsReceipt', 'Inventory', 'StockMovement', 'Invoice',
      'Payment', 'Budget', 'Notification', 'AuditLog', 'IdempotencyKey',
    ];
    keys.forEach((k, i) => { models[k] = loaded[i].default; });

    await dbMod.connectDB(process.env.MONGO_URI);
    await Promise.all(Object.values(models).map((m) => m.init()));

    const app = appMod.createApp(configMod.loadConfig({ requireDatabase: true }));
    server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (mongoose.connection.readyState === 1 && models.Quotation) {
      const { removeUploadedFileSafe } = await import('../middleware/uploadMiddleware.js');
      const files = await Promise.all([models.Quotation, models.Invoice].map(model => model.distinct('documentPath')));
      for (const file of files.flat()) {
        if (file) removeUploadedFileSafe(file);
      }
    }
    if (server) await new Promise((r) => server.close(r));
    if (dbMod) await dbMod.disconnectDB();
    if (mongodProc?.pid && mongodProc.exitCode === null && mongodProc.signalCode === null) {
      // Never remove the database directory while mongod is flushing its journal.
      await new Promise((resolve) => {
        mongodProc.once('exit', resolve);
        mongodProc.kill('SIGTERM');
      });
    }
    if (dbDir && fs.existsSync(dbDir)) {
      fs.rmSync(dbDir, { recursive: true, force: true });
    }
  });

  it('Financial Utils & CSV Sanitization unit checks', () => {
    assert.deepEqual(calcMod.splitGstComponents({ taxAmountPaise: 101, isInterState: false }), {
      cgstPaise: 50,
      sgstPaise: 51,
      igstPaise: 0,
    });
    assert.deepEqual(calcMod.splitGstComponents({ taxAmountPaise: 101, isInterState: true }), {
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 101,
    });
    assert.equal(reportServiceMod.sanitizeCsvCell('=CMD("evil")'), `"'=CMD(""evil"")"`);
    assert.equal(reportServiceMod.sanitizeCsvCell('+1+1'), `"'+1+1"`);
    assert.equal(reportServiceMod.sanitizeCsvCell('@SUM(A1)'), `"'@SUM(A1)"`);
    assert.equal(reportServiceMod.sanitizeCsvCell('  =1'), `"'  =1"`);
    assert.equal(reportServiceMod.sanitizeCsvCell('Normal Text'), '"Normal Text"');
  });

  it('Setup: Departments, Budget, Suppliers, Products, and All 6 Role Accounts', async () => {
    await models.User.create({
      name: 'Admin',
      email: 'admin@p2.local',
      passwordHash: TEST_PW,
      role: 'admin',
      status: 'active',
    });
    ctx.adminToken = await loginAs('admin@p2.local');

    ctx.deptA = (await api('POST', '/api/v1/departments', {
      token: ctx.adminToken,
      body: { name: 'Engineering', code: 'ENG' },
    })).json.data;
    ctx.deptB = (await api('POST', '/api/v1/departments', {
      token: ctx.adminToken,
      body: { name: 'Marketing', code: 'MKT' },
    })).json.data;

    ctx.budgetA = (await api('POST', '/api/v1/budgets', {
      token: ctx.adminToken,
      body: {
        department: ctx.deptA._id,
        name: 'ENG FY26-27',
        fiscalPeriod: 'FY2026-27',
        allocatedAmountPaise: 50000000, // ₹5,00,000
        startDate: dateAfter(-365),
        endDate: dateAfter(365),
      },
    })).json.data;

    ctx.sup1 = (await api('POST', '/api/v1/suppliers', {
      token: ctx.adminToken,
      body: {
        supplierCode: 'SUP-ALPHA',
        companyName: 'Alpha Tech Solutions',
        contactPerson: 'Arjun',
        email: 'alpha@p2.local',
        phone: '+91-9000000001',
        country: 'India',
        pan: 'AAAAA1111A',
        gstin: '29AAAAA1111A1Z5',
        estimatedLeadTimeDays: 4,
        rating: 4.8,
      },
    })).json.data;

    ctx.sup2 = (await api('POST', '/api/v1/suppliers', {
      token: ctx.adminToken,
      body: {
        supplierCode: 'SUP-BETA',
        companyName: 'Beta Supply Corp',
        contactPerson: 'Priya',
        email: 'beta@p2.local',
        phone: '+91-9000000002',
        country: 'India',
        estimatedLeadTimeDays: 9,
        rating: 3.6,
      },
    })).json.data;

    // Give sup1 established positive history via direct fixture
    await models.Supplier.findByIdAndUpdate(ctx.sup1._id, {
      $set: { totalOrders: 10, completedOrders: 10, delayedOrders: 0 },
    });

    const mkUser = async (data) => (await api('POST', '/api/v1/users', { token: ctx.adminToken, body: data })).json.data;
    ctx.emp = await mkUser({ name: 'Emp A', email: 'emp@p2.local', password: TEST_PW, role: 'employee', department: ctx.deptA._id });
    ctx.mgrA = await mkUser({ name: 'Mgr A', email: 'mgra@p2.local', password: TEST_PW, role: 'manager', department: ctx.deptA._id });
    ctx.mgrB = await mkUser({ name: 'Mgr B', email: 'mgrb@p2.local', password: TEST_PW, role: 'manager', department: ctx.deptB._id });
    ctx.proc = await mkUser({ name: 'Proc', email: 'proc@p2.local', password: TEST_PW, role: 'procurement_officer', department: ctx.deptA._id });
    ctx.fin = await mkUser({ name: 'Fin', email: 'fin@p2.local', password: TEST_PW, role: 'finance_officer', department: ctx.deptA._id });
    ctx.supUser1 = await mkUser({ name: 'Sup1 Rep', email: 'sup1@p2.local', password: TEST_PW, role: 'supplier', supplier: ctx.sup1._id });
    ctx.supUser2 = await mkUser({ name: 'Sup2 Rep', email: 'sup2@p2.local', password: TEST_PW, role: 'supplier', supplier: ctx.sup2._id });

    await api('PATCH', `/api/v1/departments/${ctx.deptA._id}`, { token: ctx.adminToken, body: { manager: ctx.mgrA._id } });
    await api('PATCH', `/api/v1/departments/${ctx.deptB._id}`, { token: ctx.adminToken, body: { manager: ctx.mgrB._id } });

    ctx.empToken = await loginAs('emp@p2.local');
    ctx.mgrAToken = await loginAs('mgra@p2.local');
    ctx.mgrBToken = await loginAs('mgrb@p2.local');
    ctx.procToken = await loginAs('proc@p2.local');
    ctx.finToken = await loginAs('fin@p2.local');
    ctx.sup1Token = await loginAs('sup1@p2.local');
    ctx.sup2Token = await loginAs('sup2@p2.local');

    ctx.product = (await api('POST', '/api/v1/products', {
      token: ctx.procToken,
      body: {
        name: 'Workstation Laptop',
        sku: 'SKU-WS-01',
        category: 'it-hardware',
        unitOfMeasurement: 'unit',
        referenceUnitPricePaise: 5000000, // ₹50,000
        gstRate: 18,
        preferredSuppliers: [ctx.sup1._id],
        reorderLevel: 3,
      },
    })).json.data;
  });

  it('Full End-to-End Procurement Workflow (PR -> QTN -> Rec -> PO -> PDF -> GRN -> INV -> 3-Way Match -> PAY -> Complete -> Analytics -> Audit)', async () => {
    // 1. Employee creates PR (qty 4 @ ₹50,000 = ₹2,00,000 = 20,000,000 paise) with Idempotency-Key
    const prBody = {
      title: 'Developer Laptops Batch',
      businessJustification: 'New engineering hires onboarding.',
      items: [{ product: ctx.product._id, quantity: 4 }],
      priority: 'high',
      requiredDeliveryDate: dateAfter(60),
    };
    const createDraft = () => api('POST', '/api/v1/purchase-requests', {
      token: ctx.empToken,
      body: prBody,
      headers: { 'Idempotency-Key': 'pr-create-key-0001' },
    });
    const [prRes, concurrent] = await Promise.all([createDraft(), createDraft()]);
    assert.equal(concurrent.status, 201, concurrent.text);
    assert.equal(concurrent.json.data.purchaseRequest._id, prRes.json.data.purchaseRequest._id);
    assert.equal(await models.PurchaseRequest.countDocuments({ title: prBody.title }), 1);
    assert.equal(prRes.status, 201);
    ctx.pr = prRes.json.data.purchaseRequest;
    assert.equal(ctx.pr.estimatedTotalPaise, 20000000);

    // Exact idempotent replay returns same PR
    const prReplay = await api('POST', '/api/v1/purchase-requests', {
      token: ctx.empToken,
      body: prBody,
      headers: { 'Idempotency-Key': 'pr-create-key-0001' },
    });
    assert.equal(prReplay.status, 201);
    assert.equal(prReplay.json.data.purchaseRequest._id, ctx.pr._id);

    const changed = await api('POST', '/api/v1/purchase-requests', {
      token: ctx.empToken,
      body: { ...prBody, items: [{ product: ctx.product._id, quantity: 5 }] },
      headers: { 'Idempotency-Key': 'pr-create-key-0001' },
    });
    assert.equal(changed.status, 409);
    assert.equal(changed.json.code, 'IDEMPOTENCY_KEY_REUSED');

    // Smart duplicate detection flags a second identical request
    const dupPrRes = await api('POST', '/api/v1/purchase-requests', {
      token: ctx.empToken,
      body: { ...prBody, title: 'Same Batch Again' },
    });
    assert.equal(dupPrRes.status, 201);
    assert.ok(dupPrRes.json.data.duplicateWarnings.length >= 1);
    assert.equal(dupPrRes.json.data.duplicateWarnings[0].similarityType, 'exact');

    const duplicate = '/api/v1/purchase-requests/' + dupPrRes.json.data.purchaseRequest._id;
    assert.equal((await api('PATCH', duplicate, { token: ctx.empToken, body: { title: 'Duplicate order' } })).status, 200);
    assert.equal((await api('POST', duplicate + '/cancel', { token: ctx.empToken, body: { reason: 'Duplicate request' } })).status, 200);

    // Submit PR
    const subRes = await api('POST', `/api/v1/purchase-requests/${ctx.pr._id}/submit`, {
      token: ctx.empToken,
    });
    assert.equal(subRes.status, 200);
    assert.equal(subRes.json.data.status, 'pending');

    // Pending approvals queue visible to dept A manager, NOT dept B manager
    const queueA = await api('GET', '/api/v1/purchase-requests/pending-approvals', { token: ctx.mgrAToken });
    assert.equal(queueA.status, 200);
    assert.ok(queueA.json.data.some((p) => p._id === ctx.pr._id));
    const queueB = await api('GET', '/api/v1/purchase-requests/pending-approvals', { token: ctx.mgrBToken });
    assert.equal(queueB.json.data.length, 0);

    // Cross-department approval blocked
    const crossApprove = await api('POST', `/api/v1/purchase-requests/${ctx.pr._id}/approve`, {
      token: ctx.mgrBToken,
    });
    assert.equal(crossApprove.status, 403);

    // Manager A approves -> budget reserved atomically
    const approveRes = await api('POST', `/api/v1/purchase-requests/${ctx.pr._id}/approve`, {
      token: ctx.mgrAToken,
      body: { comments: 'Approved for Q1 onboarding.' },
      headers: { 'Idempotency-Key': 'pr-approve-key-0001' },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.json.data.purchaseRequest.status, 'approved');
    assert.equal(approveRes.json.data.budget.committedAmountPaise, 20000000);

    // Duplicate approval rejected
    const dupApprove = await api('POST', `/api/v1/purchase-requests/${ctx.pr._id}/approve`, {
      token: ctx.mgrAToken,
    });
    assert.equal(dupApprove.status, 409);

    // 2. Suppliers submit quotations (Sup1 lower price & better history; Sup2 higher price; Sup1 uploads real PDF!)
    const fakePdf = new Blob(['%PDF-1.4\n1 0 obj <<>> endobj\n%%EOF'], { type: 'application/pdf' });
    const form = new FormData();
    form.append('document', fakePdf, 'quote.pdf');
    form.append('purchaseRequest', ctx.pr._id);
    form.append('items', JSON.stringify([{
      product: ctx.product._id,
      description: 'Workstation Laptop',
      quantity: 4,
      unitPricePaise: 4800000, // ₹48,000 each
      gstRate: 18,
    }]));
    form.append('estimatedDeliveryDays', '4');
    form.append('validUntil', dateAfter(150));

    const q1Res = await api('POST', '/api/v1/quotations', { token: ctx.sup1Token, body: form });
    assert.equal(q1Res.status, 201, `Supplier 1 quote failed: ${q1Res.text}`);
    ctx.q1 = q1Res.json.data;
    assert.ok(ctx.q1.documentPath);

    // Verify private quotation PDF download works for authorized supplier & blocked for competitor
    assert.equal((await api('GET', `/api/v1/quotations/${ctx.q1._id}/document`, { token: ctx.sup1Token })).status, 200);
    assert.equal((await api('GET', `/api/v1/quotations/${ctx.q1._id}/document`, { token: ctx.sup2Token })).status, 403);

    assert.equal((await api('PATCH', '/api/v1/quotations/' + ctx.q1._id, {
      token: ctx.sup1Token, body: { notes: 'Delivery confirmed' },
    })).status, 200);

    // Submit Sup1 draft quotation
    assert.equal((await api('POST', `/api/v1/quotations/${ctx.q1._id}/submit`, { token: ctx.sup1Token })).status, 200);

    // Malicious fake PDF (bad magic bytes) rejected
    const badForm = new FormData();
    badForm.append('document', new Blob(['NOT_A_REAL_PDF_EXE'], { type: 'application/pdf' }), 'evil.pdf');
    badForm.append('purchaseRequest', ctx.pr._id);
    badForm.append('items', JSON.stringify([{ product: ctx.product._id, description: 'Workstation Laptop', quantity: 4, unitPricePaise: 5000000, gstRate: 18 }]));
    badForm.append('estimatedDeliveryDays', '7');
    badForm.append('validUntil', dateAfter(150));
    const badUpload = await api('POST', '/api/v1/quotations', { token: ctx.sup2Token, body: badForm });
    assert.equal(badUpload.status, 400);
    assert.equal(badUpload.json.code, 'INVALID_FILE_SIGNATURE');

    // Valid Sup2 quotation entered by procurement
    const q2Res = await api('POST', '/api/v1/quotations', {
      token: ctx.procToken,
      body: {
        purchaseRequest: ctx.pr._id,
        supplier: ctx.sup2._id,
        items: [{
          product: ctx.product._id,
          description: 'Workstation Laptop',
          quantity: 4,
          unitPricePaise: 5200000,
          gstRate: 18,
        }],
        estimatedDeliveryDays: 9,
        validUntil: dateAfter(150),
      },
    });
    assert.equal(q2Res.status, 201);
    ctx.q2 = q2Res.json.data;

    // 3. Compare quotations & verify deterministic explainable recommendation
    const cmpRes = await api('GET', `/api/v1/quotations/compare/${ctx.pr._id}`, { token: ctx.procToken });
    assert.equal(cmpRes.status, 200);
    assert.equal(cmpRes.json.data.ranked.length, 2);
    assert.equal(cmpRes.json.data.ranked[0].quotationId, ctx.q1._id);
    assert.ok(cmpRes.json.data.ranked[0].explanation.includes('Lowest comparable'));
    assert.equal(cmpRes.json.data.ranked[1].supplier.isNewSupplier, true);

    // 4. Select winning quotation (q1); q2 automatically rejected
    const selRes = await api('POST', `/api/v1/quotations/${ctx.q1._id}/select`, { token: ctx.procToken });
    assert.equal(selRes.status, 200);
    const q2After = await models.Quotation.findById(ctx.q2._id);
    assert.equal(q2After.status, 'rejected');

    // 5. Create PO from approved PR + selected quotation
    const addr = {
      recipientName: 'HQ Receiving',
      line1: '100 Tech Park',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
    };
    const poRes = await api('POST', '/api/v1/purchase-orders', {
      token: ctx.procToken,
      body: {
        purchaseRequest: ctx.pr._id,
        selectedQuotation: ctx.q1._id,
        deliveryAddressSnapshot: addr,
        billingAddressSnapshot: addr,
        expectedDeliveryDate: dateAfter(75),
      },
      headers: { 'Idempotency-Key': 'po-create-key-0001' },
    });
    assert.equal(poRes.status, 201);
    ctx.po = poRes.json.data;
    // 4 * 4,800,000 = 19,200,000 taxable + 18% GST (3,456,000) = 22,656,000 paise
    assert.equal(ctx.po.subtotalPaise, 19200000);
    assert.equal(ctx.po.taxTotalPaise, 3456000);
    assert.equal(ctx.po.grandTotalPaise, 22656000);

    // Duplicate PO rejected
    const dupPo = await api('POST', '/api/v1/purchase-orders', {
      token: ctx.procToken,
      body: {
        purchaseRequest: ctx.pr._id,
        deliveryAddressSnapshot: addr,
        billingAddressSnapshot: addr,
        expectedDeliveryDate: dateAfter(75),
      },
    });
    assert.equal(dupPo.status, 409);

    // Draft PO PDF download includes %PDF header
    const draftPdf = await api('GET', `/api/v1/purchase-orders/${ctx.po._id}/pdf`, { token: ctx.procToken });
    assert.equal(draftPdf.status, 200);
    assert.equal(draftPdf.buffer.subarray(0, 5).toString('ascii'), '%PDF-');

    // Competitor supplier blocked from PO & PDF
    assert.equal((await api('GET', `/api/v1/purchase-orders/${ctx.po._id}`, { token: ctx.sup2Token })).status, 403);
    assert.equal((await api('GET', `/api/v1/purchase-orders/${ctx.po._id}/pdf`, { token: ctx.sup2Token })).status, 403);

    // Submit -> Approve PO (reconciles reservation from 20,000,000 -> 22,656,000 without double-reserving!)
    assert.equal((await api('POST', `/api/v1/purchase-orders/${ctx.po._id}/submit`, { token: ctx.procToken })).status, 200);
    const poApprove = await api('POST', `/api/v1/purchase-orders/${ctx.po._id}/approve`, { token: ctx.finToken });
    assert.equal(poApprove.status, 200);
    assert.equal(poApprove.json.data.budget.committedAmountPaise, 22656000);
    assert.equal(poApprove.json.data.budget.deltaPaise, 2656000);

    // Send PO -> Supplier 1 confirms -> Supplier 1 ships
    assert.equal((await api('POST', `/api/v1/purchase-orders/${ctx.po._id}/send`, { token: ctx.procToken })).status, 200);
    // Sup2 cannot confirm Sup1's order
    assert.equal((await api('POST', `/api/v1/purchase-orders/${ctx.po._id}/confirm`, { token: ctx.sup2Token })).status, 403);
    assert.equal((await api('POST', `/api/v1/purchase-orders/${ctx.po._id}/confirm`, { token: ctx.sup1Token })).status, 200);
    assert.equal(
      (await api('POST', `/api/v1/purchase-orders/${ctx.po._id}/ship`, {
        token: ctx.sup1Token,
        body: { carrier: 'BlueDart', trackingNumber: 'BD-998877' },
      })).status,
      200
    );

    // 6. Partial Goods Receipt (received 3, accepted 2, rejected 1) -> inventory becomes 2 (low_stock vs reorderLevel 3)
    const grn1 = await api('POST', '/api/v1/goods-receipts', {
      token: ctx.procToken,
      body: {
        purchaseOrder: ctx.po._id,
        warehouseLocation: 'MAIN',
        items: [{
          product: ctx.product._id,
          description: 'Workstation Laptop',
          receivedQuantity: 3,
          acceptedQuantity: 2,
          rejectedQuantity: 1,
          damagedQuantity: 1,
          inspectionNotes: '1 cracked screen rejected.',
        }],
      },
      headers: { 'Idempotency-Key': 'grn-create-key-0001' },
    });
    assert.equal(grn1.status, 201);
    assert.equal(grn1.json.data.purchaseOrderStatus, 'partially_delivered');

    let inv = await models.Inventory.findOne({ product: ctx.product._id, warehouseLocation: 'MAIN' });
    assert.equal(inv.availableQuantity, 2); // rejected NEVER added to available!
    assert.equal(inv.damagedQuantity, 1);
    assert.equal(inv.stockStatus, 'low_stock');

    // Over-receipt rejected (only 2 remaining)
    const overGrn = await api('POST', '/api/v1/goods-receipts', {
      token: ctx.procToken,
      body: {
        purchaseOrder: ctx.po._id,
        items: [{ product: ctx.product._id, description: 'Workstation Laptop', receivedQuantity: 3, acceptedQuantity: 3, rejectedQuantity: 0 }],
      },
    });
    assert.equal(overGrn.status, 409);

    // Final Goods Receipt (accepted 2) -> PO becomes delivered, inventory becomes 4 (in_stock)
    const remainingReceipt = () => api('POST', '/api/v1/goods-receipts', {
      token: ctx.procToken,
      body: {
        purchaseOrder: ctx.po._id,
        warehouseLocation: 'MAIN',
        items: [{ product: ctx.product._id, description: 'Workstation Laptop', receivedQuantity: 2, acceptedQuantity: 2, rejectedQuantity: 0 }],
      },
    });
    const receipts = await Promise.all([remainingReceipt(), remainingReceipt()]);
    assert.deepEqual(receipts.map(x => x.status).sort(), [201, 409]);
    const grn2 = receipts.find(x => x.status === 201);
    assert.equal(grn2.json.data.purchaseOrderStatus, 'delivered');

    inv = await models.Inventory.findOne({ product: ctx.product._id, warehouseLocation: 'MAIN' });
    assert.equal(inv.availableQuantity, 4);
    assert.equal(inv.stockStatus, 'in_stock');

    // Manual negative inventory adjustment rejected
    const badAdj = await api('POST', `/api/v1/inventory/${inv._id}/adjust`, {
      token: ctx.procToken,
      body: { quantityDelta: -10, reason: 'Invalid drop' },
    });
    assert.equal(badAdj.status, 409);

    // 7. Three-way matching discrepancy test (inflated price)
    const badInv = await api('POST', '/api/v1/invoices', {
      token: ctx.sup1Token,
      body: {
        supplierInvoiceNumber: 'ALPHA-BAD-01',
        purchaseOrder: ctx.po._id,
        items: [{ product: ctx.product._id, description: 'Workstation Laptop', quantity: 4, unitPricePaise: 5100000, gstRate: 18 }],
        invoiceDate: dateAfter(0),
        dueDate: dateAfter(30),
      },
    });
    assert.equal(badInv.status, 201);
    const badMatch = await api('POST', `/api/v1/invoices/${badInv.json.data._id}/match`, { token: ctx.finToken });
    assert.equal(badMatch.status, 200);
    assert.equal(badMatch.json.data.invoice.status, 'discrepancy');
    assert.equal(badMatch.json.data.invoice.threeWayMatchStatus, 'mismatch_price');
    // Cannot approve mismatched invoice
    assert.equal((await api('POST', `/api/v1/invoices/${badInv.json.data._id}/approve`, { token: ctx.finToken })).status, 409);
    // Reject bad invoice so it doesn't hold open balance or invoiced qty
    assert.equal(
      (await api('POST', `/api/v1/invoices/${badInv.json.data._id}/reject`, {
        token: ctx.finToken,
        body: { reason: 'Unit price exceeds PO rate.' },
      })).status,
      200
    );

    const line = {
      product: ctx.product._id, description: 'Workstation Laptop',
      quantity: 3, unitPricePaise: 4800000, gstRate: 18,
    };
    const split = await api('POST', '/api/v1/invoices', {
      token: ctx.sup1Token,
      body: {
        supplierInvoiceNumber: 'ALPHA-SPLIT',
        purchaseOrder: ctx.po._id,
        items: [line, { ...line, gstRate: 28 }],
        shippingChargesPaise: 100,
        invoiceDate: dateAfter(0),
        dueDate: dateAfter(30),
      },
    });
    assert.equal(split.status, 201, split.text);
    const splitUrl = `/api/v1/invoices/${split.json.data._id}`;
    const splitMatch = await api('POST', splitUrl + '/match', {
      token: ctx.finToken, body: { override: 'false', overrideReason: 'No override' },
    });
    assert.equal(splitMatch.status, 200, splitMatch.text);
    assert.equal(splitMatch.json.data.invoice.status, 'discrepancy');
    const fields = splitMatch.json.data.invoice.discrepancies.map((d) => d.field);
    for (const field of ['items.1.quantity', 'items.1.gstRate', 'shippingChargesPaise']) {
      assert.ok(fields.includes(field), field);
    }
    assert.equal((await api('POST', splitUrl + '/reject', {
      token: ctx.finToken, body: { reason: 'Excess quantity and charges.' },
    })).status, 200);

    // 8. Valid invoice -> 3-way match passes -> Approve
    const invRes = await api('POST', '/api/v1/invoices', {
      token: ctx.sup1Token,
      body: {
        supplierInvoiceNumber: 'ALPHA-OK-001',
        purchaseOrder: ctx.po._id,
        items: [{ product: ctx.product._id, description: 'Workstation Laptop', quantity: 4, unitPricePaise: 4800000, gstRate: 18 }],
        invoiceDate: dateAfter(0),
        dueDate: dateAfter(30),
      },
    });
    assert.equal(invRes.status, 201);
    ctx.invoice = invRes.json.data;
    assert.equal(ctx.invoice.grandTotalPaise, 22656000);

    // Duplicate supplier invoice blocked
    assert.equal(
      (await api('POST', '/api/v1/invoices', {
        token: ctx.sup1Token,
        body: {
          supplierInvoiceNumber: 'alpha-ok-001',
          purchaseOrder: ctx.po._id,
          items: [{ product: ctx.product._id, description: 'Workstation Laptop', quantity: 4, unitPricePaise: 4800000, gstRate: 18 }],
          invoiceDate: dateAfter(0),
          dueDate: dateAfter(30),
        },
      })).status,
      409
    );

    const rival = await api('POST', '/api/v1/invoices', {
      token: ctx.sup1Token,
      body: { supplierInvoiceNumber: 'ALPHA-RACE', purchaseOrder: ctx.po._id,
        items: [{ ...line, quantity: 4 }], invoiceDate: dateAfter(0), dueDate: dateAfter(30) },
    });
    assert.equal(rival.status, 201);
    const matches = await Promise.all([ctx.invoice, rival.json.data].map(row =>
      api('POST', `/api/v1/invoices/${row._id}/match`, { token: ctx.finToken })));
    assert.deepEqual(matches.map(x => x.json.data.invoice.status).sort(), ['discrepancy', 'matched']);
    const matchOk = matches.find(x => x.json.data.invoice.status === 'matched');
    ctx.invoice = matchOk.json.data.invoice;
    const loser = matches.find(x => x !== matchOk).json.data.invoice;
    assert.equal((await api('POST', `/api/v1/invoices/${loser._id}/reject`, {
      token: ctx.finToken, body: { reason: 'Duplicate allocation.' },
    })).status, 200);
    assert.equal(matchOk.status, 200);
    assert.equal(matchOk.json.data.invoice.threeWayMatchStatus, 'matched');
    assert.equal((await api('POST', `/api/v1/invoices/${ctx.invoice._id}/approve`, { token: ctx.finToken })).status, 200);

    // 9. Partial Payment (10,000,000 paise) + Overpayment rejection + Final Payment (12,656,000 paise)
    // Supplier cannot record payment
    assert.equal(
      (await api('POST', '/api/v1/payments', {
        token: ctx.sup1Token,
        body: { invoice: ctx.invoice._id, amountPaise: 1000, paymentMethod: 'neft', transactionReference: 'FAKE' },
      })).status,
      403
    );

    const pay1 = await api('POST', '/api/v1/payments', {
      token: ctx.finToken,
      body: {
        invoice: ctx.invoice._id,
        amountPaise: 10000000,
        paymentMethod: 'neft',
        transactionReference: 'UTR-PART-001',
      },
      headers: { 'Idempotency-Key': 'pay-key-part-0001' },
    });
    assert.equal(pay1.status, 201);
    assert.equal(pay1.json.data.invoice.status, 'partially_paid');
    assert.equal(pay1.json.data.invoice.outstandingAmountPaise, 12656000);
    assert.equal(pay1.json.data.budget.committedAmountPaise, 12656000);
    assert.equal(pay1.json.data.budget.spentAmountPaise, 10000000);

    // Duplicate transaction ref rejected
    assert.equal(
      (await api('POST', '/api/v1/payments', {
        token: ctx.finToken,
        body: { invoice: ctx.invoice._id, amountPaise: 1000, paymentMethod: 'neft', transactionReference: 'UTR-PART-001' },
      })).status,
      409
    );

    // Overpayment rejected
    assert.equal(
      (await api('POST', '/api/v1/payments', {
        token: ctx.finToken,
        body: { invoice: ctx.invoice._id, amountPaise: 12656001, paymentMethod: 'rtgs', transactionReference: 'UTR-OVER' },
      })).status,
      409
    );

    // Final payment settles invoice completely & transfers remaining commitment -> spent
    const pay2 = await api('POST', '/api/v1/payments', {
      token: ctx.finToken,
      body: {
        invoice: ctx.invoice._id,
        amountPaise: 12656000,
        paymentMethod: 'rtgs',
        transactionReference: 'UTR-FINAL-002',
      },
    });
    assert.equal(pay2.status, 201);
    assert.equal(pay2.json.data.invoice.status, 'paid');
    assert.equal(pay2.json.data.invoice.outstandingAmountPaise, 0);
    assert.equal(pay2.json.data.budget.committedAmountPaise, 0);
    assert.equal(pay2.json.data.budget.spentAmountPaise, 22656000);
    assert.equal(pay2.json.data.budget.remainingAmountPaise, 50000000 - 22656000);

    // 10. Complete Purchase Order
    const completeRes = await api('POST', `/api/v1/purchase-orders/${ctx.po._id}/complete`, {
      token: ctx.procToken,
    });
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.json.data.status, 'completed');

    // 11. Dashboard metrics reflect live DB reconciliation
    const dash = await api('GET', '/api/v1/dashboard/summary', { token: ctx.adminToken });
    assert.equal(dash.status, 200);
    assert.equal(dash.json.data.purchaseOrders.completed, 1);
    assert.equal(dash.json.data.budgets.spentAmountPaise, 22656000);
    assert.equal(dash.json.data.budgets.committedAmountPaise, 0);
    assert.equal(dash.json.data.finance.actualPaidExpenditurePaise, 22656000);

    // 12. Reports & CSV export
    const read = (path, token) => api('GET', '/api/v1/' + path, { token });
    for (const path of [`quotations/${ctx.q1._id}`, `quotations/${ctx.q1._id}/document`,
      `quotations/compare/${ctx.pr._id}`, `purchase-orders/${ctx.po._id}/pdf`]) {
      assert.equal((await read(path, ctx.mgrAToken)).status, 200, path);
      assert.equal((await read(path, ctx.mgrBToken)).status, 403, path);
    }
    for (const path of [`quotations?purchaseRequest=${ctx.pr._id}`, `goods-receipts?purchaseOrder=${ctx.po._id}`]) {
      const own = await read(path, ctx.mgrAToken);
      assert.ok(own.json.data.length > 0);
      assert.deepEqual((await read(path, ctx.mgrBToken)).json.data, []);
      if (path.startsWith('goods')) assert.equal((await read('goods-receipts/' + own.json.data[0]._id, ctx.mgrBToken)).status, 403);
    }
    const exportPath = 'reports/export?type=purchase-orders&format=csv&department=' + ctx.deptA._id;
    for (const [token, allowed] of [[ctx.mgrAToken, true], [ctx.mgrBToken, false]]) {
      const csv = await read(exportPath, token);
      assert.equal(csv.status, 200);
      assert.equal(csv.text.includes(ctx.po.orderNumber), allowed);
      assert.equal((await read('dashboard/summary', token)).json.data.purchaseOrders.total, Number(allowed));
    }
    const supplierOrder = await read('purchase-orders/' + ctx.po._id, ctx.sup1Token);
    assert.equal(supplierOrder.status, 200);
    assert.equal(supplierOrder.json.data.budget, undefined);
    assert.equal(supplierOrder.json.data.budgetReservedAmountPaise, undefined);
    assert.equal((await read('invoices/' + ctx.invoice._id, ctx.sup2Token)).status, 403);
    assert.equal((await read('invoices/' + ctx.invoice._id + '/document', ctx.sup2Token)).status, 403);
    assert.equal((await read('payments', ctx.sup1Token)).status, 403);
    const ownQuote = await read('quotations/' + ctx.q1._id, ctx.sup1Token);
    assert.equal(ownQuote.json.data.purchaseRequest.items[0].estimatedUnitPricePaise, undefined);
    const csvRes = await api('GET', '/api/v1/reports/export?type=purchase-orders&format=csv', { token: ctx.adminToken });
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.headers.get('content-type').includes('text/csv'));
    assert.ok(csvRes.text.includes(ctx.po.orderNumber));

    const pdfRep = await api('GET', '/api/v1/reports/export?type=payments&format=pdf', { token: ctx.finToken });
    assert.equal(pdfRep.status, 200);
    assert.equal(pdfRep.buffer.subarray(0, 5).toString('ascii'), '%PDF-');

    // 13. Notifications & Audit Logs
    const unread = await api('GET', '/api/v1/notifications/unread-count', { token: ctx.empToken });
    assert.equal(unread.status, 200);
    assert.ok(unread.json.data.unreadCount >= 1);
    assert.equal((await api('PATCH', '/api/v1/notifications/read-all', { token: ctx.empToken })).status, 200);

    // Audit logs strictly admin-only
    assert.equal((await api('GET', '/api/v1/audit-logs', { token: ctx.procToken })).status, 403);
    const logs = await api('GET', '/api/v1/audit-logs?limit=20', { token: ctx.adminToken });
    assert.equal(logs.status, 200);
    assert.ok(logs.json.pagination.total >= 15);
  });

  it('Concurrency: simultaneous budget reservations cannot over-commit department budget', async () => {
    const tightBudget = (await api('POST', '/api/v1/budgets', {
      token: ctx.finToken,
      body: {
        department: ctx.deptB._id,
        name: 'Tight Budget',
        fiscalPeriod: 'FY2026-27',
        allocatedAmountPaise: 1000000, // ₹10,000 only
        startDate: dateAfter(-365),
        endDate: dateAfter(365),
      },
    })).json.data;

    const { reserveBudget } = await import('../services/budgetService.js');
    const stale = await models.Budget.findById(tightBudget._id);
    const results = await Promise.allSettled([
      reserveBudget({ budgetId: tightBudget._id, amountPaise: 600000 }),
      reserveBudget({ budgetId: tightBudget._id, amountPaise: 600000 }),
    ]);

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r) => r.status === 'rejected');
    assert.equal(succeeded.length, 1);
    assert.equal(failed.length, 1);

    stale.allocatedAmountPaise = 100000;
    await assert.rejects(stale.save(), mongoose.Error.VersionError);
    const fresh = await models.Budget.findById(tightBudget._id);
    assert.equal(fresh.committedAmountPaise, 600000);
  });

  it('Recommendation engine excludes expired/inactive suppliers and penalizes incomplete quotes', () => {
    const pr = {
      currency: 'INR',
      items: [
        { product: 'p1', description: 'Item 1', quantity: 2 },
        { product: 'p2', description: 'Item 2', quantity: 1 },
      ],
    };
    const future = new Date(Date.now() + 86400000 * 10);
    const past = new Date(Date.now() - 86400000);

    const res = recommendationMod.rankQuotations({
      purchaseRequest: pr,
      quotations: [
        {
          _id: 'q-complete',
          quotationNumber: 'QTN-C',
          status: 'submitted',
          currency: 'INR',
          validUntil: future,
          estimatedDeliveryDays: 5,
          totalAmountPaise: 100000,
          subtotalPaise: 100000,
          supplier: { _id: 's1', companyName: 'Complete Co', status: 'active', rating: 4, totalOrders: 5, completedOrders: 5, delayedOrders: 0 },
          items: [
            { product: 'p1', quantity: 2 },
            { product: 'p2', quantity: 1 },
          ],
        },
        {
          _id: 'q-incomplete',
          quotationNumber: 'QTN-I',
          status: 'submitted',
          currency: 'INR',
          validUntil: future,
          estimatedDeliveryDays: 1,
          totalAmountPaise: 10000, // artificially cheap because missing item 2!
          subtotalPaise: 10000,
          supplier: { _id: 's2', companyName: 'Incomplete Co', status: 'active', rating: 5, totalOrders: 10, completedOrders: 10, delayedOrders: 0 },
          items: [{ product: 'p1', quantity: 2 }],
        },
        {
          _id: 'q-expired',
          quotationNumber: 'QTN-E',
          status: 'submitted',
          currency: 'INR',
          validUntil: past,
          estimatedDeliveryDays: 2,
          totalAmountPaise: 50000,
          subtotalPaise: 50000,
          supplier: { _id: 's3', companyName: 'Expired Co', status: 'active', rating: 5, totalOrders: 5, completedOrders: 5, delayedOrders: 0 },
          items: [{ product: 'p1', quantity: 2 }, { product: 'p2', quantity: 1 }],
        },
      ],
    });

    assert.equal(res.excluded.length, 1);
    assert.equal(res.excluded[0].quotationId, 'q-expired');
    assert.equal(res.ranked[0].quotationId, 'q-complete');
    assert.equal(res.ranked[1].completeness.isComplete, false);
  });

  it('Payment reversal atomically restores invoice balance and budget without deleting payment', async () => {
    const payment = await models.Payment.findOne({ transactionReference: 'UTR-PART-001' });
    const rev = await api('POST', `/api/v1/payments/${payment._id}/reverse`, {
      token: ctx.finToken,
      body: { reason: 'Duplicate bank advice reconciliation.' },
    });
    assert.equal(rev.status, 200);
    assert.equal((await api('POST', `/api/v1/payments/${payment._id}/reverse`, {
      token: ctx.finToken, body: { reason: 'Repeated bank advice reversal.' },
    })).status, 409);
    assert.equal(rev.json.data.payment.status, 'reversed');
    assert.equal(rev.json.data.invoice.outstandingAmountPaise, 10000000);
    assert.equal(rev.json.data.invoice.status, 'partially_paid');
    const budget = await models.Budget.findById(ctx.budgetA._id);
    assert.equal(budget.spentAmountPaise, 12656000);
    assert.equal(budget.committedAmountPaise, 0);
  });

  it('Rolls back an interrupted transaction on the isolated replica set', async () => {
    const { runInTransaction } = await import('../utils/transaction.js');
    const before = await models.Budget.findById(ctx.budgetA._id);
    await assert.rejects(runInTransaction(async session => {
      await models.Budget.updateOne({ _id: before._id }, { $inc: { committedAmountPaise: 100 } }, { session });
      throw new Error('Interrupted workflow');
    }), /Interrupted workflow/);
    assert.equal((await models.Budget.findById(before._id)).committedAmountPaise, before.committedAmountPaise);
  });

  it('Starts production server on isolated replica set and shuts down gracefully', async () => {
    const port = await getFreePort();
    const child = spawn(process.execPath, ['server.js'], {
      env: { ...process.env, NODE_ENV: 'production', BCRYPT_SALT_ROUNDS: '12', CLIENT_URL: 'https://demo.example.org', PORT: String(port) },
      stdio: 'ignore',
    });
    const exit = new Promise(resolve => child.once('exit', resolve));
    try {
      await waitForPort(port);
      const result = await fetch(`http://127.0.0.1:${port}/api/health`);
      assert.equal(result.status, 200);
      assert.equal(result.headers.get('x-content-type-options'), 'nosniff');
    } finally {
      child.kill('SIGTERM');
      assert.equal(await exit, 0);
    }
  });

  it('Renders long multi-page orders and bounded reports', async () => {
    const { generatePurchaseOrderPdfBuffer } = await import('../services/pdfService.js');
    const order = { ...ctx.po, supplierSnapshot: { companyName: 'Long Company '.repeat(12) },
      items: Array.from({ length: 80 }, () => ({ ...ctx.po.items[0], nameSnapshot: 'Precision workstation '.repeat(8) })) };
    const pdf = await generatePurchaseOrderPdfBuffer(order);
    assert.ok(pdf.toString('latin1').split('/Type /Page\n').length > 3);
    const rows = Array.from({ length: 5000 }, (_, n) => ({ name: 'Text '.repeat(30) + n }));
    const cols = [{ header: 'Name', accessor: r => r.name }];
    assert.equal(reportServiceMod.buildCsvString(cols, rows).split('\r\n').length, 5001);
    const report = await reportServiceMod.buildSimpleReportPdfBuffer('Report', cols, rows);
    assert.ok(report.toString('latin1').split('/Type /Page\n').length > 3);
  });

  it('Revokes the previous scope and fails closed for unassigned manager reports', async () => {
    const changed = await api('PATCH', '/api/v1/users/' + ctx.mgrB._id, {
      token: ctx.adminToken, body: { department: null },
    });
    assert.equal(changed.status, 200, changed.text);
    assert.equal((await api('GET', '/api/v1/auth/me', { token: ctx.mgrBToken })).status, 401);
    const token = await loginAs('mgrb@p2.local');
    for (const path of ['reports/purchase-orders', 'reports/export?type=budgets&format=csv', 'quotations', 'goods-receipts']) {
      assert.equal((await api('GET', '/api/v1/' + path, { token })).status, 403, path);
    }
  });

  it('Checks report reads, inbox ownership, administrative controls and cancellation release', async () => {
    async function request(method, path, body, token = ctx.adminToken) {
      const response = await api(method, '/api/v1/' + path, { token, body });
      assert.ok([200, 201].includes(response.status), path + ' ' + response.status + ' ' + response.json?.message);
      return response.json.data;
    }
    for (const path of ['inventory/low-stock', 'payments', 'dashboard/supplier-performance',
      'dashboard/department-spending', 'reports/purchase-orders', 'reports/spending', 'reports/inventory',
      'reports/budgets', 'reports/invoices', 'reports/payments', 'suppliers/' + ctx.sup1._id]) {
      await request('GET', path);
    }
    const [notice] = await request('GET', 'notifications', undefined, ctx.empToken);
    const noticePath = 'notifications/' + notice._id + '/read';
    assert.equal((await api('PATCH', '/api/v1/' + noticePath, { token: ctx.sup1Token })).status, 404);
    await request('PATCH', noticePath, {}, ctx.empToken);
    await request('PATCH', 'budgets/' + ctx.budgetA._id, { notes: 'Verified budget' });
    const before = await models.Budget.findById(ctx.budgetA._id);
    const { purchaseRequest: pr } = await request('POST', 'purchase-requests', {
      title: 'Spare workstation', businessJustification: 'Spare stock for onboarding',
      items: [{ product: ctx.product._id, quantity: 1 }], requiredDeliveryDate: dateAfter(60),
    }, ctx.empToken);
    const path = 'purchase-requests/' + pr._id;
    await request('POST', path + '/submit', {}, ctx.empToken);
    await request('POST', path + '/approve', {}, ctx.mgrAToken);
    const items = [{ product: ctx.product._id, description: 'Workstation Laptop', quantity: 1, unitPricePaise: 5000000, gstRate: 18 }];
    const quote = await request('POST', 'quotations', {
      purchaseRequest: pr._id, supplier: ctx.sup2._id, items, estimatedDeliveryDays: 7, validUntil: dateAfter(60),
    });
    await request('POST', 'quotations/' + quote._id + '/reject', { reason: 'Unavailable schedule' });
    const addr = { recipientName: 'HQ Receiving', line1: '100 Tech Park', city: 'Bengaluru', state: 'Karnataka', postalCode: '560001' };
    const order = await request('POST', 'purchase-orders', {
      purchaseRequest: pr._id, supplier: ctx.sup1._id, items,
      deliveryAddressSnapshot: addr, billingAddressSnapshot: addr, expectedDeliveryDate: dateAfter(30),
    });
    const po = 'purchase-orders/' + order._id;
    await request('PATCH', po, { notes: 'Pending stock check' });
    await request('POST', po + '/submit', {});
    await request('POST', po + '/approve', {});
    const form = new FormData();
    const pdf = await reportServiceMod.buildSimpleReportPdfBuffer('Invoice', [{ header: 'Item', accessor: row => row.description }], items);
    form.append('document', new Blob([pdf], { type: 'application/pdf' }), 'invoice.pdf');
    for (const [key, value] of Object.entries({ purchaseOrder: order._id, supplierInvoiceNumber: 'DOC-001',
      items: JSON.stringify(items), invoiceDate: dateAfter(0), dueDate: dateAfter(30) })) form.append(key, value);
    const invoice = await request('POST', 'invoices', form);
    assert.equal((await api('POST', '/api/v1/' + po + '/cancel', {
      token: ctx.procToken, body: { reason: 'Unresolved invoice' },
    })).status, 409);
    const doc = await api('GET', '/api/v1/invoices/' + invoice._id + '/document', { token: ctx.sup1Token });
    assert.equal(doc.status, 200);
    assert.deepEqual(doc.buffer, pdf);
    const mismatch = await request('POST', 'invoices/' + invoice._id + '/match', {});
    assert.equal(mismatch.invoice.status, 'discrepancy');
    await request('POST', 'invoices/' + invoice._id + '/reject', { reason: 'No delivery' });
    await request('POST', po + '/cancel', { reason: 'Order withdrawn' });
    const after = await models.Budget.findById(ctx.budgetA._id);
    assert.equal(after.committedAmountPaise, before.committedAmountPaise);
    assert.equal(after.spentAmountPaise, before.spentAmountPaise);
    await request('PATCH', 'products/' + ctx.product._id + '/status', { isActive: false });
    await request('PATCH', 'suppliers/' + ctx.sup2._id + '/status', { status: 'suspended' });
    await request('PATCH', 'users/' + ctx.supUser2._id + '/status', { status: 'inactive' });
    assert.equal((await api('GET', '/api/v1/auth/me', { token: ctx.sup2Token })).status, 403);
  });

  it('Seeds the optional workflow twice on a separate disposable replica-set database', async () => {
    const uri = process.env.MONGO_URI.replace('/smart_procurement_p2?', '/isolated_demo?');
    assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:\d+\/isolated_demo\?/);
    for (let n = 0; n < 2; n++) {
      const child = spawn(process.execPath, ['scripts/seed.js'], {
        env: { ...process.env, MONGO_URI: uri, ALLOW_DEV_SEED: 'true', SEED_INCLUDE_WORKFLOWS: 'true',
          SEED_ADMIN_PASSWORD: TEST_PW, SEED_DEFAULT_USER_PASSWORD: TEST_PW, SEED_ADMIN_EMAIL: 'demo-admin@example.test' },
        stdio: ['ignore', 'ignore', 'inherit'],
      });
      assert.equal(await new Promise(resolve => child.once('exit', resolve)), 0);
    }
    const db = mongoose.connection.useDb('isolated_demo');
    assert.equal(await db.collection('users').countDocuments(), 6);
    assert.equal(await db.collection('payments').countDocuments(), 1);
    const budget = await db.collection('budgets').findOne({ spentAmountPaise: 5000000 });
    assert.equal(budget.committedAmountPaise, 10340000);
  });

  it('Smart Alerts endpoint runs deterministic evaluation safely', async () => {
    const alerts = await api('GET', '/api/v1/dashboard/alerts?persist=true', { token: ctx.adminToken });
    assert.equal(alerts.status, 200);
    assert.equal(alerts.json.data.mode, 'on_demand_deterministic');
    assert.ok(typeof alerts.json.data.counts.lowStock === 'number');
  });
});
