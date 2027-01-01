import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import net from 'node:net';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

const TEST_JWT_SECRET = crypto.randomBytes(48).toString('hex');
const TEST_STRONG_PASSWORD = `Test!${crypto.randomBytes(6).toString('hex')}A9`;
const ALT_STRONG_PASSWORD = `Next!${crypto.randomBytes(6).toString('hex')}B8`;

// Configure isolated test environment before importing app/models
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = TEST_JWT_SECRET;
process.env.JWT_EXPIRES_IN = '1h';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.ALLOW_PUBLIC_REGISTRATION = 'false';
process.env.BCRYPT_SALT_ROUNDS = '4';
process.env.RATE_LIMIT_MAX_REQUESTS = '1000';
process.env.AUTH_RATE_LIMIT_MAX_REQUESTS = '100';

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
  throw new Error(`Timed out waiting for MongoDB on ${host}:${port}`);
}

describe('Phase 1 Backend Integration & Database Tests', () => {
  let mongodProc = null;
  let dbDir = null;
  let server = null;
  let baseUrl = '';
  let configMod;
  let dbMod;
  let appMod;
  let models = {};
  let budgetService;

  const state = {};

  async function api(method, urlPath, { token, body, headers = {} } = {}) {
    const reqHeaders = { ...headers };
    if (token) reqHeaders.Authorization = `Bearer ${token}`;
    let payload;
    if (body !== undefined) {
      reqHeaders['Content-Type'] = reqHeaders['Content-Type'] || 'application/json';
      payload = typeof body === 'string' ? body : JSON.stringify(body);
    }

    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: reqHeaders,
      body: payload,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, headers: res.headers, json, text };
  }

  async function loginAs(email, password = TEST_STRONG_PASSWORD) {
    const res = await api('POST', '/api/v1/auth/login', {
      body: { email, password },
    });
    assert.equal(res.status, 200, `Login failed for ${email}: ${res.text}`);
    return res.json.data.token;
  }

  before(async () => {
    const mongoPort = await getFreePort();
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-proc-test-'));
    process.env.MONGO_URI = `mongodb://127.0.0.1:${mongoPort}/smart_procurement_test`;

    mongodProc = spawn(
      process.env.MONGOD_BINARY || 'mongod',
      ['--dbpath', dbDir, '--port', String(mongoPort), '--bind_ip', '127.0.0.1', '--quiet', '--logpath', path.join(dbDir, 'mongod.log')],
      { stdio: 'ignore' }
    );

    await waitForPort(mongoPort);

    configMod = await import('../config/env.js');
    configMod.resetConfigCache();
    dbMod = await import('../config/db.js');
    appMod = await import('../app.js');
    budgetService = await import('../services/budgetService.js');

    const [
      User,
      Department,
      Supplier,
      Product,
      PurchaseRequest,
      Quotation,
      PurchaseOrder,
      GoodsReceipt,
      Inventory,
      Invoice,
      Payment,
      Budget,
      Notification,
      AuditLog,
    ] = await Promise.all([
      import('../models/User.js'),
      import('../models/Department.js'),
      import('../models/Supplier.js'),
      import('../models/Product.js'),
      import('../models/PurchaseRequest.js'),
      import('../models/Quotation.js'),
      import('../models/PurchaseOrder.js'),
      import('../models/GoodsReceipt.js'),
      import('../models/Inventory.js'),
      import('../models/Invoice.js'),
      import('../models/Payment.js'),
      import('../models/Budget.js'),
      import('../models/Notification.js'),
      import('../models/AuditLog.js'),
    ]);

    models = {
      User: User.default,
      Department: Department.default,
      Supplier: Supplier.default,
      Product: Product.default,
      PurchaseRequest: PurchaseRequest.default,
      Quotation: Quotation.default,
      PurchaseOrder: PurchaseOrder.default,
      GoodsReceipt: GoodsReceipt.default,
      Inventory: Inventory.default,
      Invoice: Invoice.default,
      Payment: Payment.default,
      Budget: Budget.default,
      Notification: Notification.default,
      AuditLog: AuditLog.default,
    };

    await dbMod.connectDB(process.env.MONGO_URI);
    await Promise.all(Object.values(models).map((m) => m.init()));

    const app = appMod.createApp(configMod.loadConfig({ requireDatabase: true }));
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (dbMod) {
      await dbMod.disconnectDB();
    }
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

  it('Foundation: root, health, 404, malformed JSON, CORS, NoSQL guard', async () => {
    const root = await api('GET', '/');
    assert.equal(root.status, 200);
    assert.equal(root.json.success, true);
    assert.ok(root.json.data.phase >= 1);
    assert.ok(root.headers.get('x-request-id'));
    assert.equal(root.headers.get('x-powered-by'), null);

    const health = await api('GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.data.database.connected, true);
    assert.equal(health.json.data.database.status, 'connected');

    const notFound = await api('GET', '/api/v1/does-not-exist');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.json.success, false);

    const badJson = await api('POST', '/api/v1/auth/login', {
      body: '{"email": bad-json',
    });
    assert.equal(badJson.status, 400);
    assert.equal(badJson.json.code, 'INVALID_JSON');

    const badCors = await api('GET', '/api/health', {
      headers: { Origin: 'https://malicious.example.com' },
    });
    assert.equal(badCors.status, 403);
    assert.equal(badCors.json.code, 'CORS_FORBIDDEN');

    const nosql = await api('POST', '/api/v1/auth/login', {
      body: { email: { $ne: '' }, password: 'x' },
    });
    assert.equal(nosql.status, 400);
    assert.equal(nosql.json.code, 'INVALID_INPUT_KEYS');
  });

  it('Foundation: health reports 503 when database is disconnected', async () => {
    await dbMod.disconnectDB();
    try {
      const res = await api('GET', '/api/health');
      assert.equal(res.status, 503);
      assert.equal(res.json.success, false);
    } finally {
      await dbMod.connectDB(process.env.MONGO_URI);
    }
  });

  it('Authentication: bootstrap admin, hashing, disabled public register, login & errors', async () => {
    state.admin = await models.User.create({
      name: 'Root Admin',
      email: 'admin@test.local',
      passwordHash: TEST_STRONG_PASSWORD,
      role: 'admin',
      status: 'active',
    });

    const rawAdmin = await models.User.findById(state.admin._id).select('+passwordHash');
    assert.notEqual(rawAdmin.passwordHash, TEST_STRONG_PASSWORD);
    assert.match(rawAdmin.passwordHash, /^\$2[aby]\$/);

    // Public registration disabled by default
    const regDisabled = await api('POST', '/api/v1/auth/register', {
      body: {
        name: 'New User',
        email: 'new@test.local',
        password: TEST_STRONG_PASSWORD,
      },
    });
    assert.equal(regDisabled.status, 403);

    // Login success
    const loginRes = await api('POST', '/api/v1/auth/login', {
      body: { email: 'ADMIN@TEST.LOCAL', password: TEST_STRONG_PASSWORD },
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.json.data.token);
    assert.equal(loginRes.json.data.user.passwordHash, undefined);
    assert.equal(loginRes.json.data.user.tokenVersion, undefined);
    state.adminToken = loginRes.json.data.token;

    // Invalid credentials (wrong password & unknown email return identical message)
    const wrongPw = await api('POST', '/api/v1/auth/login', {
      body: { email: 'admin@test.local', password: 'WrongPassword!123' },
    });
    const unknown = await api('POST', '/api/v1/auth/login', {
      body: { email: 'nobody@test.local', password: 'WrongPassword!123' },
    });
    assert.equal(wrongPw.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrongPw.json.message, unknown.json.message);

    // Unauthorized access
    const noAuth = await api('GET', '/api/v1/auth/me');
    assert.equal(noAuth.status, 401);

    // Malformed JWT
    const badJwt = await api('GET', '/api/v1/auth/me', { token: 'not.a.valid.jwt' });
    assert.equal(badJwt.status, 401);

    // Expired JWT
    const expiredJwt = jwt.sign(
      { sub: state.admin._id.toString(), role: 'admin', tv: 0 },
      TEST_JWT_SECRET,
      {
        algorithm: 'HS256',
        expiresIn: -10,
        issuer: 'smart-procurement-api',
        audience: 'smart-procurement-client',
      }
    );
    const expRes = await api('GET', '/api/v1/auth/me', { token: expiredJwt });
    assert.equal(expRes.status, 401);
    assert.equal(expRes.json.code, 'TOKEN_EXPIRED');

    // /me profile safe serialization
    const me = await api('GET', '/api/v1/auth/me', { token: state.adminToken });
    assert.equal(me.status, 200);
    assert.equal(me.json.data.user.email, 'admin@test.local');
    assert.equal(me.json.data.user.passwordHash, undefined);
  });

  it('Authentication: public registration forces employee role and blocks privileged role escalation', async () => {
    process.env.ALLOW_PUBLIC_REGISTRATION = 'true';
    configMod.resetConfigCache();
    const regApp = appMod.createApp(configMod.loadConfig({ requireDatabase: true }));
    const regServer = http.createServer(regApp);
    await new Promise((r) => regServer.listen(0, '127.0.0.1', r));
    const regUrl = `http://127.0.0.1:${regServer.address().port}`;

    try {
      // Attempt to pass role: 'admin'
      const escalated = await fetch(`${regUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Attacker',
          email: 'attacker@test.local',
          password: TEST_STRONG_PASSWORD,
          role: 'admin',
        }),
      });
      assert.equal(escalated.status, 400);

      // Valid public signup gets employee role
      const ok = await fetch(`${regUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Public Signup',
          email: 'signup@test.local',
          password: TEST_STRONG_PASSWORD,
        }),
      });
      assert.equal(ok.status, 201);
      const body = await ok.json();
      assert.equal(body.data.user.role, 'employee');
    } finally {
      await new Promise((r) => regServer.close(r));
      process.env.ALLOW_PUBLIC_REGISTRATION = 'false';
      configMod.resetConfigCache();
    }
  });

  it('Master Data: Departments, Suppliers, Users (all 6 roles), Products, Budgets', async () => {
    // 1. Departments
    const deptITRes = await api('POST', '/api/v1/departments', {
      token: state.adminToken,
      body: { name: 'Engineering', code: 'ENG', description: 'Engineering dept' },
    });
    assert.equal(deptITRes.status, 201);
    state.deptIT = deptITRes.json.data;

    const deptOpsRes = await api('POST', '/api/v1/departments', {
      token: state.adminToken,
      body: { name: 'Operations', code: 'OPS', description: 'Operations dept' },
    });
    assert.equal(deptOpsRes.status, 201);
    state.deptOps = deptOpsRes.json.data;

    // Duplicate department code
    const dupDept = await api('POST', '/api/v1/departments', {
      token: state.adminToken,
      body: { name: 'Engineering Duplicate', code: 'eng' },
    });
    assert.equal(dupDept.status, 409);

    // 2. Suppliers
    const badGstin = await api('POST', '/api/v1/suppliers', {
      token: state.adminToken,
      body: {
        companyName: 'Bad Tax Supplier',
        contactPerson: 'Jane',
        email: 'badtax@test.local',
        phone: '+91-9876543211',
        country: 'India',
        pan: 'ABCDE1234F',
        gstin: '29ZZZZZ9999Z1Z5',
      },
    });
    assert.equal(badGstin.status, 400);

    const perfCounterAttack = await api('POST', '/api/v1/suppliers', {
      token: state.adminToken,
      body: {
        companyName: 'Counter Attack',
        contactPerson: 'Eve',
        email: 'eve@test.local',
        phone: '+91-9876543212',
        totalOrders: 999,
      },
    });
    assert.equal(perfCounterAttack.status, 400);

    const sup1Res = await api('POST', '/api/v1/suppliers', {
      token: state.adminToken,
      body: {
        supplierCode: 'SUP-ONE',
        companyName: 'Alpha Components Pvt Ltd',
        contactPerson: 'Rohan',
        email: 'alpha@test.local',
        phone: '+91-9876543210',
        country: 'India',
        pan: 'KLMNO9876P',
        gstin: '29KLMNO9876P1Z5',
        categories: ['electronics', 'hardware'],
        estimatedLeadTimeDays: 4,
        rating: 4.8,
      },
    });
    assert.equal(sup1Res.status, 201);
    state.supplier1 = sup1Res.json.data;

    const sup2Res = await api('POST', '/api/v1/suppliers', {
      token: state.adminToken,
      body: {
        supplierCode: 'SUP-TWO',
        companyName: 'Beta Office Supplies',
        contactPerson: 'Meera',
        email: 'beta@test.local',
        phone: '+91-9876500000',
        country: 'India',
        categories: ['stationery'],
        estimatedLeadTimeDays: 10,
        rating: 3.9,
      },
    });
    assert.equal(sup2Res.status, 201);
    state.supplier2 = sup2Res.json.data;

    // 3. Create users for remaining 5 roles
    const createUser = async (payload) => {
      const r = await api('POST', '/api/v1/users', { token: state.adminToken, body: payload });
      assert.equal(r.status, 201, `User create failed: ${r.text}`);
      return r.json.data;
    };

    state.employee = await createUser({
      name: 'Emp One',
      email: 'employee@test.local',
      password: TEST_STRONG_PASSWORD,
      role: 'employee',
      department: state.deptIT._id,
    });
    state.manager = await createUser({
      name: 'Mgr IT',
      email: 'manager@test.local',
      password: TEST_STRONG_PASSWORD,
      role: 'manager',
      department: state.deptIT._id,
    });
    state.procurement = await createUser({
      name: 'Proc Officer',
      email: 'procurement@test.local',
      password: TEST_STRONG_PASSWORD,
      role: 'procurement_officer',
      department: state.deptOps._id,
    });
    state.finance = await createUser({
      name: 'Finance Officer',
      email: 'finance@test.local',
      password: TEST_STRONG_PASSWORD,
      role: 'finance_officer',
      department: state.deptOps._id,
    });
    state.supplierUser = await createUser({
      name: 'Alpha Rep',
      email: 'supplier@test.local',
      password: TEST_STRONG_PASSWORD,
      role: 'supplier',
      supplier: state.supplier1._id,
    });
    state.inactiveUser = await createUser({
      name: 'Inactive User',
      email: 'inactive@test.local',
      password: TEST_STRONG_PASSWORD,
      role: 'employee',
      status: 'inactive',
    });

    // Assign IT manager to IT dept, then block assigning same manager to OPS dept
    const assignMgr = await api('PATCH', `/api/v1/departments/${state.deptIT._id}`, {
      token: state.adminToken,
      body: { manager: state.manager._id },
    });
    assert.equal(assignMgr.status, 200);

    const conflictMgr = await api('PATCH', `/api/v1/departments/${state.deptOps._id}`, {
      token: state.adminToken,
      body: { manager: state.manager._id },
    });
    assert.equal(conflictMgr.status, 409);

    // Supplier user rejected as department manager
    const supplierAsMgr = await api('PATCH', `/api/v1/departments/${state.deptOps._id}`, {
      token: state.adminToken,
      body: { manager: state.supplierUser._id },
    });
    assert.equal(supplierAsMgr.status, 400);

    // Inactive login rejected
    const inactiveLogin = await api('POST', '/api/v1/auth/login', {
      body: { email: 'inactive@test.local', password: TEST_STRONG_PASSWORD },
    });
    assert.equal(inactiveLogin.status, 403);

    // Login tokens for all active roles
    state.employeeToken = await loginAs('employee@test.local');
    state.managerToken = await loginAs('manager@test.local');
    state.procurementToken = await loginAs('procurement@test.local');
    state.financeToken = await loginAs('finance@test.local');
    state.supplierToken = await loginAs('supplier@test.local');

    // 4. Products (procurement officer creates)
    const prodRes = await api('POST', '/api/v1/products', {
      token: state.procurementToken,
      body: {
        name: 'Server Rack 42U',
        sku: 'SKU-RACK-42',
        category: 'hardware',
        unitOfMeasurement: 'unit',
        referenceUnitPricePaise: 4500000,
        currency: 'INR',
        gstRate: 18,
        hsnSacCode: '85176290',
        preferredSuppliers: [state.supplier1._id],
        reorderLevel: 2,
      },
    });
    assert.equal(prodRes.status, 201);
    state.product1 = prodRes.json.data;

    // Duplicate SKU
    const dupSku = await api('POST', '/api/v1/products', {
      token: state.procurementToken,
      body: {
        name: 'Duplicate Rack',
        sku: 'sku-rack-42',
        category: 'hardware',
        unitOfMeasurement: 'unit',
        referenceUnitPricePaise: 10000,
      },
    });
    assert.equal(dupSku.status, 409);

    // Invalid price (negative / float)
    const negPrice = await api('POST', '/api/v1/products', {
      token: state.procurementToken,
      body: {
        name: 'Bad Price Item',
        sku: 'SKU-BAD-1',
        category: 'hardware',
        unitOfMeasurement: 'unit',
        referenceUnitPricePaise: -500,
      },
    });
    assert.equal(negPrice.status, 400);

    const floatPrice = await api('POST', '/api/v1/products', {
      token: state.procurementToken,
      body: {
        name: 'Float Price Item',
        sku: 'SKU-BAD-2',
        category: 'hardware',
        unitOfMeasurement: 'unit',
        referenceUnitPricePaise: 99.95,
      },
    });
    assert.equal(floatPrice.status, 400);

    // 5. Budgets (finance officer creates)
    const badDateBudget = await api('POST', '/api/v1/budgets', {
      token: state.financeToken,
      body: {
        department: state.deptIT._id,
        name: 'Invalid Range Budget',
        fiscalPeriod: 'FY2026-27',
        allocatedAmountPaise: 1000000,
        startDate: '2027-03-31',
        endDate: '2026-04-01',
      },
    });
    assert.equal(badDateBudget.status, 400);

    const tamperBudget = await api('POST', '/api/v1/budgets', {
      token: state.financeToken,
      body: {
        department: state.deptIT._id,
        name: 'Tamper Attempt',
        fiscalPeriod: 'FY2026-27',
        allocatedAmountPaise: 1000000,
        committedAmountPaise: 500,
        startDate: '2026-04-01',
        endDate: '2027-03-31',
      },
    });
    assert.equal(tamperBudget.status, 400);

    const budgetITRes = await api('POST', '/api/v1/budgets', {
      token: state.financeToken,
      body: {
        department: state.deptIT._id,
        name: 'IT FY26-27',
        fiscalPeriod: 'FY2026-27',
        allocatedAmountPaise: 10000000,
        startDate: '2026-04-01',
        endDate: '2027-03-31',
      },
    });
    assert.equal(budgetITRes.status, 201);
    state.budgetIT = budgetITRes.json.data;

    const budgetOpsRes = await api('POST', '/api/v1/budgets', {
      token: state.financeToken,
      body: {
        department: state.deptOps._id,
        name: 'OPS FY26-27',
        fiscalPeriod: 'FY2026-27',
        allocatedAmountPaise: 5000000,
        startDate: '2026-04-01',
        endDate: '2027-03-31',
      },
    });
    assert.equal(budgetOpsRes.status, 201);
    state.budgetOps = budgetOpsRes.json.data;
  });

  it('Authorization: enforces RBAC and department/supplier ownership boundaries', async () => {
    // Employee restrictions
    assert.equal((await api('GET', '/api/v1/users', { token: state.employeeToken })).status, 403);
    assert.equal((await api('GET', '/api/v1/budgets', { token: state.employeeToken })).status, 403);
    assert.equal((await api('GET', '/api/v1/suppliers', { token: state.employeeToken })).status, 403);
    assert.equal((await api('GET', '/api/v1/products', { token: state.employeeToken })).status, 200);
    assert.equal(
      (await api('POST', '/api/v1/products', { token: state.employeeToken, body: {} })).status,
      403
    );

    // Manager sees ONLY own department budgets
    const mgrBudgets = await api('GET', '/api/v1/budgets', { token: state.managerToken });
    assert.equal(mgrBudgets.status, 200);
    assert.equal(mgrBudgets.json.data.length, 1);
    assert.equal(mgrBudgets.json.data[0].name, 'IT FY26-27');

    const mgrOwnBudget = await api('GET', `/api/v1/budgets/${state.budgetIT._id}`, {
      token: state.managerToken,
    });
    assert.equal(mgrOwnBudget.status, 200);

    const mgrOtherBudget = await api('GET', `/api/v1/budgets/${state.budgetOps._id}`, {
      token: state.managerToken,
    });
    assert.equal(mgrOtherBudget.status, 403);

    // Supplier sees/updates ONLY own profile with restricted fields
    const supList = await api('GET', '/api/v1/suppliers', { token: state.supplierToken });
    assert.equal(supList.status, 200);
    assert.equal(supList.json.data.length, 1);
    assert.equal(supList.json.data[0]._id, state.supplier1._id);

    const supOther = await api('GET', `/api/v1/suppliers/${state.supplier2._id}`, {
      token: state.supplierToken,
    });
    assert.equal(supOther.status, 403);

    const supUpdateRating = await api('PATCH', `/api/v1/suppliers/${state.supplier1._id}`, {
      token: state.supplierToken,
      body: { rating: 5 },
    });
    assert.equal(supUpdateRating.status, 400);

    const supUpdateContact = await api('PATCH', `/api/v1/suppliers/${state.supplier1._id}`, {
      token: state.supplierToken,
      body: { contactPerson: 'Rohan Updated' },
    });
    assert.equal(supUpdateContact.status, 200);
    assert.equal(supUpdateContact.json.data.contactPerson, 'Rohan Updated');

    // Supplier blocked from products & departments
    assert.equal((await api('GET', '/api/v1/products', { token: state.supplierToken })).status, 403);
    assert.equal((await api('GET', '/api/v1/departments', { token: state.supplierToken })).status, 403);

    // Procurement blocked from users and budget mutations
    assert.equal((await api('GET', '/api/v1/users', { token: state.procurementToken })).status, 403);
    assert.equal(
      (await api('PATCH', `/api/v1/budgets/${state.budgetIT._id}`, {
        token: state.procurementToken,
        body: { allocatedAmountPaise: 99999999 },
      })).status,
      403
    );

    // Finance reads suppliers/products, manages budgets, blocked from creating products
    assert.equal((await api('GET', '/api/v1/suppliers', { token: state.financeToken })).status, 200);
    assert.equal((await api('GET', '/api/v1/products', { token: state.financeToken })).status, 200);
    assert.equal(
      (await api('POST', '/api/v1/products', { token: state.financeToken, body: {} })).status,
      403
    );

    // Invalid ObjectId returns 400
    assert.equal(
      (await api('GET', '/api/v1/products/not-an-id', { token: state.adminToken })).status,
      400
    );
  });

  it('User security: self-protection, last active admin protection, password change & role change token invalidation', async () => {
    // Admin cannot deactivate or demote self / last active admin
    assert.equal(
      (await api('DELETE', `/api/v1/users/${state.admin._id}`, { token: state.adminToken })).status,
      409
    );
    assert.equal(
      (await api('PATCH', `/api/v1/users/${state.admin._id}/role`, {
        token: state.adminToken,
        body: { role: 'employee' },
      })).status,
      409
    );

    // Employee password change invalidates old token immediately
    const pwChange = await api('PUT', '/api/v1/auth/change-password', {
      token: state.employeeToken,
      body: {
        currentPassword: TEST_STRONG_PASSWORD,
        newPassword: ALT_STRONG_PASSWORD,
        confirmPassword: ALT_STRONG_PASSWORD,
      },
    });
    assert.equal(pwChange.status, 200);
    const oldTokenCheck = await api('GET', '/api/v1/auth/me', { token: state.employeeToken });
    assert.equal(oldTokenCheck.status, 401);
    const newTokenCheck = await api('GET', '/api/v1/auth/me', { token: pwChange.json.data.token });
    assert.equal(newTokenCheck.status, 200);

    // Search, pagination & whitelist sort
    const listRes = await api('GET', '/api/v1/users?page=1&limit=2&sortBy=name&sortOrder=asc', {
      token: state.adminToken,
    });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.data.length, 2);
    assert.ok(listRes.json.pagination.total >= 7);

    const badSort = await api('GET', '/api/v1/users?sortBy=passwordHash', {
      token: state.adminToken,
    });
    assert.equal(badSort.status, 400);

    // Safe deactivation rejects active token immediately with 403 ACCOUNT_INACTIVE
    const deact = await api('DELETE', `/api/v1/users/${state.employee._id}`, {
      token: state.adminToken,
    });
    assert.equal(deact.status, 200);
    assert.equal(deact.json.data.status, 'inactive');
    const afterDeact = await api('GET', '/api/v1/auth/me', { token: pwChange.json.data.token });
    assert.equal(afterDeact.status, 403);
    assert.equal(afterDeact.json.code, 'ACCOUNT_INACTIVE');

    // Role change invalidates existing token immediately with 401 TOKEN_INVALIDATED
    const roleChange = await api('PATCH', `/api/v1/users/${state.finance._id}/role`, {
      token: state.adminToken,
      body: { role: 'procurement_officer', department: state.deptOps._id },
    });
    assert.equal(roleChange.status, 200);
    const afterRoleChange = await api('GET', '/api/v1/auth/me', { token: state.financeToken });
    assert.equal(afterRoleChange.status, 401);
    assert.equal(afterRoleChange.json.code, 'TOKEN_INVALIDATED');
    // Restore finance role for any subsequent assertions
    await api('PATCH', `/api/v1/users/${state.finance._id}/role`, {
      token: state.adminToken,
      body: { role: 'finance_officer', department: state.deptOps._id },
    });
    state.financeToken = await loginAs('finance@test.local');
  });

  it('Security: auth rate limiter returns 429 with Retry-After header', async () => {
    const baseCfg = configMod.loadConfig({ requireDatabase: true });
    const strictCfg = Object.freeze({
      ...baseCfg,
      authRateLimit: Object.freeze({ windowMs: 60000, maxRequests: 2 }),
    });
    const rlApp = appMod.createApp(strictCfg);
    const rlServer = http.createServer(rlApp);
    await new Promise((r) => rlServer.listen(0, '127.0.0.1', r));
    const rlUrl = `http://127.0.0.1:${rlServer.address().port}`;
    try {
      const attempt = () =>
        fetch(`${rlUrl}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'nobody@test.local', password: 'WrongPassword!123' }),
        });
      const r1 = await attempt();
      const r2 = await attempt();
      const r3 = await attempt();
      assert.equal(r1.status, 401);
      assert.equal(r2.status, 401);
      assert.equal(r3.status, 429);
      assert.ok(r3.headers.get('retry-after'));
    } finally {
      await new Promise((r) => rlServer.close(r));
    }
  });

  it('Budget Service & Safe Deactivation: atomic reservation, expenditure, reduction guard', async () => {
    // Reserve 4000000 paise
    const reserved = await budgetService.reserveBudget({
      budgetId: state.budgetIT._id,
      amountPaise: 4000000,
    });
    assert.equal(reserved.committedAmountPaise, 4000000);
    assert.equal(reserved.remainingAmountPaise, 6000000);

    // Attempt over-reservation
    await assert.rejects(
      () =>
        budgetService.reserveBudget({
          budgetId: state.budgetIT._id,
          amountPaise: 7000000,
        }),
      /Insufficient available budget/
    );

    // Convert 2500000 of commitment to spent
    const spent = await budgetService.recordBudgetExpenditure({
      budgetId: state.budgetIT._id,
      amountPaise: 2500000,
      releaseCommittedPaise: 2500000,
    });
    assert.equal(spent.committedAmountPaise, 1500000);
    assert.equal(spent.spentAmountPaise, 2500000);
    assert.equal(spent.remainingAmountPaise, 6000000);

    // API rejects reducing allocatedAmountPaise below 4000000 (1500000 + 2500000)
    const reduceFail = await api('PATCH', `/api/v1/budgets/${state.budgetIT._id}`, {
      token: state.financeToken,
      body: { allocatedAmountPaise: 3000000 },
    });
    assert.equal(reduceFail.status, 409);

    // Release remaining commitment
    const released = await budgetService.releaseBudgetReservation({
      budgetId: state.budgetIT._id,
      amountPaise: 1500000,
    });
    assert.equal(released.committedAmountPaise, 0);

    // Safe close via DELETE
    const closed = await api('DELETE', `/api/v1/budgets/${state.budgetOps._id}`, {
      token: state.financeToken,
    });
    assert.equal(closed.status, 200);
    assert.equal(closed.json.data.status, 'closed');

    // Safe deactivate product, supplier, department
    assert.equal(
      (await api('DELETE', `/api/v1/products/${state.product1._id}`, { token: state.procurementToken })).json.data.isActive,
      false
    );
    assert.equal(
      (await api('DELETE', `/api/v1/suppliers/${state.supplier2._id}`, { token: state.procurementToken })).json.data.status,
      'inactive'
    );
    assert.equal(
      (await api('DELETE', `/api/v1/departments/${state.deptOps._id}`, { token: state.adminToken })).json.data.department.isActive,
      false
    );
  });

  it('Database Models: validates all Phase 2 workflow models and AuditLog immutability', async () => {
    const pr = await models.PurchaseRequest.create({
      requestNumber: 'PR-20261231-TEST01',
      requestedBy: state.manager._id,
      department: state.deptIT._id,
      title: 'Server Expansion',
      businessJustification: 'Capacity upgrade for FY26-27',
      items: [
        {
          product: state.product1._id,
          description: 'Server Rack 42U',
          quantity: 2,
          estimatedUnitPricePaise: 4500000,
          estimatedLineTotalPaise: 9000000,
        },
      ],
      estimatedTotalPaise: 9000000,
      requiredDeliveryDate: new Date('2027-02-01'),
    });

    const qtn = await models.Quotation.create({
      quotationNumber: 'QTN-20261231-TEST01',
      supplier: state.supplier1._id,
      purchaseRequest: pr._id,
      items: [
        {
          product: state.product1._id,
          description: 'Server Rack 42U',
          quantity: 2,
          unitPricePaise: 4400000,
          gstRate: 18,
          taxAmountPaise: 1584000,
          lineTotalPaise: 10384000,
        },
      ],
      subtotalPaise: 8800000,
      taxTotalPaise: 1584000,
      totalAmountPaise: 10384000,
      estimatedDeliveryDays: 5,
      validUntil: new Date('2027-01-31'),
    });

    const addr = {
      line1: '1 Tech Park',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
    };

    // Grand total mismatch rejected
    await assert.rejects(() =>
      models.PurchaseOrder.create({
        orderNumber: 'PO-20261231-BAD001',
        supplier: state.supplier1._id,
        department: state.deptIT._id,
        items: [
          {
            nameSnapshot: 'Server Rack 42U',
            quantity: 2,
            unitPricePaise: 4400000,
            taxableAmountPaise: 8800000,
            taxAmountPaise: 1584000,
            lineTotalPaise: 10384000,
          },
        ],
        subtotalPaise: 8800000,
        taxTotalPaise: 1584000,
        shippingChargesPaise: 0,
        grandTotalPaise: 100,
        deliveryAddressSnapshot: addr,
        billingAddressSnapshot: addr,
        expectedDeliveryDate: new Date('2027-02-01'),
        createdBy: state.procurement._id,
      })
    );

    const po = await models.PurchaseOrder.create({
      orderNumber: 'PO-20261231-TEST01',
      purchaseRequest: pr._id,
      selectedQuotation: qtn._id,
      supplier: state.supplier1._id,
      department: state.deptIT._id,
      items: [
        {
          product: state.product1._id,
          nameSnapshot: 'Server Rack 42U',
          skuSnapshot: 'SKU-RACK-42',
          quantity: 2,
          unitPricePaise: 4400000,
          taxableAmountPaise: 8800000,
          taxAmountPaise: 1584000,
          lineTotalPaise: 10384000,
        },
      ],
      subtotalPaise: 8800000,
      taxTotalPaise: 1584000,
      shippingChargesPaise: 0,
      grandTotalPaise: 10384000,
      deliveryAddressSnapshot: addr,
      billingAddressSnapshot: addr,
      expectedDeliveryDate: new Date('2027-02-01'),
      createdBy: state.procurement._id,
    });

    // GoodsReceipt accepted + rejected must equal received
    await assert.rejects(() =>
      models.GoodsReceipt.create({
        receiptNumber: 'GRN-20261231-BAD01',
        purchaseOrder: po._id,
        supplier: state.supplier1._id,
        receivedBy: state.procurement._id,
        items: [
          {
            description: 'Server Rack 42U',
            orderedQuantity: 2,
            receivedQuantity: 2,
            acceptedQuantity: 1,
            rejectedQuantity: 0,
          },
        ],
      })
    );

    const grn = await models.GoodsReceipt.create({
      receiptNumber: 'GRN-20261231-TEST01',
      purchaseOrder: po._id,
      supplier: state.supplier1._id,
      receivedBy: state.procurement._id,
      items: [
        {
          product: state.product1._id,
          description: 'Server Rack 42U',
          orderedQuantity: 2,
          receivedQuantity: 2,
          acceptedQuantity: 2,
          rejectedQuantity: 0,
        },
      ],
    });

    // Inventory auto-status and unique (product, warehouseLocation)
    const inv = await models.Inventory.create({
      product: state.product1._id,
      warehouseLocation: 'MAIN',
      availableQuantity: 2,
      reorderLevel: 5,
    });
    assert.equal(inv.stockStatus, 'low_stock');
    await assert.rejects(() =>
      models.Inventory.create({
        product: state.product1._id,
        warehouseLocation: 'main',
        availableQuantity: 1,
      })
    );

    // Invoice duplicate per supplier rejected & outstanding auto-computed
    const invoice = await models.Invoice.create({
      supplierInvoiceNumber: 'SUP-INV-1001',
      internalInvoiceNumber: 'INV-20261231-TEST01',
      supplier: state.supplier1._id,
      purchaseOrder: po._id,
      goodsReceipts: [grn._id],
      items: [
        {
          product: state.product1._id,
          description: 'Server Rack 42U',
          quantity: 2,
          unitPricePaise: 4400000,
          taxAmountPaise: 1584000,
          lineTotalPaise: 10384000,
        },
      ],
      invoiceDate: new Date('2026-12-31'),
      dueDate: new Date('2027-01-30'),
      subtotalPaise: 8800000,
      taxTotalPaise: 1584000,
      grandTotalPaise: 10384000,
      amountPaidPaise: 384000,
    });
    assert.equal(invoice.outstandingAmountPaise, 10000000);

    await assert.rejects(() =>
      models.Invoice.create({
        supplierInvoiceNumber: 'sup-inv-1001',
        internalInvoiceNumber: 'INV-20261231-TEST02',
        supplier: state.supplier1._id,
        purchaseOrder: po._id,
        items: invoice.items,
        invoiceDate: new Date('2026-12-31'),
        dueDate: new Date('2027-01-30'),
        subtotalPaise: 8800000,
        taxTotalPaise: 1584000,
        grandTotalPaise: 10384000,
      })
    );

    // Payment positive paise constraint
    await assert.rejects(() =>
      models.Payment.create({
        paymentReference: 'PAY-20261231-BAD01',
        supplier: state.supplier1._id,
        invoice: invoice._id,
        purchaseOrder: po._id,
        amountPaise: 0,
        paymentMethod: 'neft',
        recordedBy: state.finance._id,
      })
    );

    const payment = await models.Payment.create({
      paymentReference: 'PAY-20261231-TEST01',
      supplier: state.supplier1._id,
      invoice: invoice._id,
      purchaseOrder: po._id,
      amountPaise: 384000,
      paymentMethod: 'neft',
      transactionReference: 'UTR123456789',
      recordedBy: state.finance._id,
    });
    assert.equal(payment.status, 'completed');

    // Notification readAt sync
    const notif = await models.Notification.create({
      recipient: state.manager._id,
      title: 'PO Created',
      message: 'Purchase order PO-20261231-TEST01 created.',
      type: 'order_update',
      relatedEntityType: 'PurchaseOrder',
      relatedEntityId: po._id,
      isRead: true,
    });
    assert.ok(notif.readAt instanceof Date);

    // AuditLogs were written and are immutable
    const auditCount = await models.AuditLog.countDocuments();
    assert.ok(auditCount >= 10, `Expected >= 10 audit logs, got ${auditCount}`);
    const leakedSecret = await models.AuditLog.findOne({
      $or: [
        { 'updatedState.passwordHash': { $nin: [null, '[REDACTED]'] } },
        { 'previousState.passwordHash': { $nin: [null, '[REDACTED]'] } },
      ],
    });
    assert.equal(leakedSecret, null);

    await assert.rejects(
      () => models.AuditLog.deleteMany({}),
      /immutable/
    );
    await assert.rejects(
      () => models.AuditLog.updateOne({}, { $set: { action: 'delete' } }),
      /immutable/
    );
  });

  it('Seed script: rejects execution without ALLOW_DEV_SEED and is idempotent when enabled', async () => {
    const runScript = (envOverrides) =>
      new Promise((resolve) => {
        const proc = spawn('node', ['scripts/seed.js'], {
          cwd: path.resolve(process.cwd()),
          env: { ...process.env, ...envOverrides },
        });
        let stderr = '';
        let stdout = '';
        proc.stdout.on('data', (d) => { stdout += d.toString(); });
        proc.stderr.on('data', (d) => { stderr += d.toString(); });
        proc.on('close', (code) => resolve({ code, stdout, stderr }));
      });

    const blocked = await runScript({ ALLOW_DEV_SEED: 'false' });
    assert.equal(blocked.code, 1);

    const seedEnv = {
      NODE_ENV: 'development',
      BCRYPT_SALT_ROUNDS: '10',
      ALLOW_DEV_SEED: 'true',
      SEED_ADMIN_EMAIL: 'seed-admin@smartprocure.local',
      SEED_ADMIN_PASSWORD: TEST_STRONG_PASSWORD,
      SEED_DEFAULT_USER_PASSWORD: TEST_STRONG_PASSWORD,
    };

    const first = await runScript(seedEnv);
    assert.equal(first.code, 0, `First seed failed: ${first.stderr}`);
    assert.match(first.stdout, /Completed idempotent development seeding/);

    const second = await runScript(seedEnv);
    assert.equal(second.code, 0, `Second seed failed: ${second.stderr}`);
    assert.match(second.stdout, /"created":\{"departments":0,"suppliers":0,"users":0,"products":0,"budgets":0\}/);
  });

  it('Mongoose connection health check object exists', () => {
    assert.equal(mongoose.connection.readyState, 1);
  });
});
