/**
 * Idempotent development seed script for Smart Procurement Phase 1.
 *
 * Safeguards:
 * - Refuses to run when NODE_ENV === 'production'.
 * - Requires ALLOW_DEV_SEED=true explicitly.
 * - Requires SEED_ADMIN_PASSWORD and SEED_DEFAULT_USER_PASSWORD from environment.
 * - Never deletes collections or overwrites existing records/credentials.
 * - Clearly marks all created entities as demonstration data.
 */
import mongoose from 'mongoose';
import { loadConfig } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import Department from '../models/Department.js';
import Supplier from '../models/Supplier.js';
import Product from '../models/Product.js';
import Budget from '../models/Budget.js';
import User from '../models/User.js';
import PurchaseRequest from '../models/PurchaseRequest.js';
import Quotation from '../models/Quotation.js';
import PurchaseOrder from '../models/PurchaseOrder.js';
import GoodsReceipt from '../models/GoodsReceipt.js';
import Inventory from '../models/Inventory.js';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';
import {
  AUDIT_ACTIONS,
  BUDGET_STATUS,
  ENTITY_TYPES,
  GOODS_RECEIPT_STATUS,
  INVENTORY_STOCK_STATUS,
  INVOICE_STATUS,
  NOTIFICATION_TYPES,
  PAYMENT_STATUS,
  PURCHASE_ORDER_STATUS,
  PURCHASE_REQUEST_STATUS,
  QUOTATION_STATUS,
  ROLES,
  SUPPLIER_STATUS,
  THREE_WAY_MATCH_STATUS,
  USER_STATUS,
} from '../utils/constants.js';
import { calculateDocumentTotals } from '../utils/calculateTotals.js';
import { STRONG_PASSWORD_REGEX } from '../validators/authValidator.js';

function assertSeedSafety(config) {
  if (config.isProduction) {
    throw new Error('Development seeding is strictly forbidden in production.');
  }

  if (String(process.env.ALLOW_DEV_SEED || '').toLowerCase() !== 'true') {
    throw new Error('Refusing to seed: set ALLOW_DEV_SEED=true explicitly to run demo seeding.');
  }

  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const userPassword = process.env.SEED_DEFAULT_USER_PASSWORD;

  if (!adminPassword || !STRONG_PASSWORD_REGEX.test(adminPassword)) {
    throw new Error(
      'SEED_ADMIN_PASSWORD must be provided via environment and meet strong password requirements.'
    );
  }
  if (!userPassword || !STRONG_PASSWORD_REGEX.test(userPassword)) {
    throw new Error(
      'SEED_DEFAULT_USER_PASSWORD must be provided via environment and meet strong password requirements.'
    );
  }

  return { adminPassword, userPassword };
}

async function findOrCreateDepartment(data, summary) {
  const existing = await Department.findOne({ code: data.code });
  if (existing) {
    summary.skipped.departments += 1;
    return existing;
  }
  const created = await Department.create(data);
  summary.created.departments += 1;
  return created;
}

async function findOrCreateSupplier(data, summary) {
  const orConditions = [{ supplierCode: data.supplierCode }, { email: data.email }];
  if (data.gstin) orConditions.push({ gstin: data.gstin });
  if (data.pan) orConditions.push({ pan: data.pan });

  const existing = await Supplier.findOne({ $or: orConditions });
  if (existing) {
    summary.skipped.suppliers += 1;
    return existing;
  }
  const created = await Supplier.create(data);
  summary.created.suppliers += 1;
  return created;
}

async function findOrCreateUser(data, summary) {
  const existing = await User.findOne({ email: data.email.toLowerCase() });
  if (existing) {
    summary.skipped.users += 1;
    return existing;
  }
  const created = await User.create(data);
  summary.created.users += 1;
  return created;
}

async function findOrCreateProduct(data, summary) {
  const existing = await Product.findOne({ sku: data.sku });
  if (existing) {
    summary.skipped.products += 1;
    return existing;
  }
  const created = await Product.create(data);
  summary.created.products += 1;
  return created;
}

async function findOrCreateBudget(data, summary) {
  const existing = await Budget.findOne({
    department: data.department,
    fiscalPeriod: data.fiscalPeriod,
    name: data.name,
  });
  if (existing) {
    summary.skipped.budgets += 1;
    return existing;
  }
  const created = await Budget.create(data);
  summary.created.budgets += 1;
  return created;
}

async function runSeed() {
  const config = loadConfig({ requireDatabase: true });
  const { adminPassword, userPassword } = assertSeedSafety(config);

  const summary = {
    created: { departments: 0, suppliers: 0, users: 0, products: 0, budgets: 0 },
    skipped: { departments: 0, suppliers: 0, users: 0, products: 0, budgets: 0 },
  };

  await connectDB(config.mongoUri);

  try {
    // 1. Sample Departments
    const deptIT = await findOrCreateDepartment(
      {
        name: 'Information Technology (Demo)',
        code: 'DEMO-IT',
        description: 'Demo department for software, hardware, and cloud procurement.',
        isActive: true,
      },
      summary
    );
    const deptOps = await findOrCreateDepartment(
      {
        name: 'Operations (Demo)',
        code: 'DEMO-OPS',
        description: 'Demo department for office supplies, logistics, and facilities.',
        isActive: true,
      },
      summary
    );
    const deptFin = await findOrCreateDepartment(
      {
        name: 'Finance (Demo)',
        code: 'DEMO-FIN',
        description: 'Demo department governing budgets, invoices, and payments.',
        isActive: true,
      },
      summary
    );

    // 2. Sample Suppliers
    const supplierAcme = await findOrCreateSupplier(
      {
        supplierCode: 'SUP-DEMO-ACME',
        companyName: 'Acme Office Tech Pvt Ltd (Demo)',
        contactPerson: 'Rohan Sharma',
        email: 'sales@acme-demo.smartprocure.local',
        phone: '+91-9876543210',
        website: 'https://acme-demo.example.com',
        address: {
          line1: '101 Cyber Park, MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560001',
        },
        country: 'India',
        pan: 'ABCDE1234F',
        gstin: '29ABCDE1234F1Z5',
        categories: ['it-hardware', 'peripherals'],
        paymentTerms: 'net_30',
        estimatedLeadTimeDays: 5,
        rating: 4.5,
        status: SUPPLIER_STATUS.ACTIVE,
      },
      summary
    );

    const supplierNexus = await findOrCreateSupplier(
      {
        supplierCode: 'SUP-DEMO-NEXUS',
        companyName: 'Nexus Facilities Supply LLP (Demo)',
        contactPerson: 'Meera Nair',
        email: 'orders@nexus-demo.smartprocure.local',
        phone: '+91-9876501234',
        website: 'https://nexus-demo.example.com',
        address: {
          line1: '42 Industrial Estate',
          city: 'Pune',
          state: 'Maharashtra',
          postalCode: '411001',
        },
        country: 'India',
        pan: 'FGHIJ5678K',
        gstin: '27FGHIJ5678K1Z2',
        categories: ['office-supplies', 'furniture'],
        paymentTerms: 'net_45',
        estimatedLeadTimeDays: 7,
        rating: 4.2,
        status: SUPPLIER_STATUS.ACTIVE,
      },
      summary
    );

    // 3. Sample Users (all 6 roles) — never escalates or overwrites existing accounts
    const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@smartprocure.local').trim().toLowerCase();
    const existingAdmin = await User.findOne({ role: ROLES.ADMIN });
    if (existingAdmin && existingAdmin.email !== adminEmail) {
      console.warn('[seed] Another admin account already exists; skipping demo admin creation.');
      summary.skipped.users += 1;
    } else {
      await findOrCreateUser(
        {
          name: 'System Admin (Demo)',
          email: adminEmail,
          passwordHash: adminPassword,
          role: ROLES.ADMIN,
          department: deptIT._id,
          employeeId: 'DEMO-EMP-001',
          status: USER_STATUS.ACTIVE,
        },
        summary
      );
    }

    const demoManager = await findOrCreateUser(
      {
        name: 'IT Manager (Demo)',
        email: 'manager@smartprocure.local',
        passwordHash: userPassword,
        role: ROLES.MANAGER,
        department: deptIT._id,
        employeeId: 'DEMO-EMP-002',
        status: USER_STATUS.ACTIVE,
      },
      summary
    );

    if (!deptIT.manager) {
      deptIT.manager = demoManager._id;
      await deptIT.save();
    }

    await findOrCreateUser(
      {
        name: 'Demo Employee',
        email: 'employee@smartprocure.local',
        passwordHash: userPassword,
        role: ROLES.EMPLOYEE,
        department: deptOps._id,
        employeeId: 'DEMO-EMP-003',
        status: USER_STATUS.ACTIVE,
      },
      summary
    );

    await findOrCreateUser(
      {
        name: 'Procurement Officer (Demo)',
        email: 'procurement@smartprocure.local',
        passwordHash: userPassword,
        role: ROLES.PROCUREMENT_OFFICER,
        department: deptOps._id,
        employeeId: 'DEMO-EMP-004',
        status: USER_STATUS.ACTIVE,
      },
      summary
    );

    await findOrCreateUser(
      {
        name: 'Finance Officer (Demo)',
        email: 'finance@smartprocure.local',
        passwordHash: userPassword,
        role: ROLES.FINANCE_OFFICER,
        department: deptFin._id,
        employeeId: 'DEMO-EMP-005',
        status: USER_STATUS.ACTIVE,
      },
      summary
    );

    await findOrCreateUser(
      {
        name: 'Acme Supplier Rep (Demo)',
        email: 'supplier@smartprocure.local',
        passwordHash: userPassword,
        role: ROLES.SUPPLIER,
        supplier: supplierAcme._id,
        status: USER_STATUS.ACTIVE,
      },
      summary
    );

    // 4. Sample Products (prices in INR paise: e.g. 6500000 = ₹65,000.00)
    await findOrCreateProduct(
      {
        name: 'Enterprise Laptop 14" (Demo)',
        sku: 'SKU-DEMO-LAP14',
        description: 'Demo business laptop with 16GB RAM and 512GB SSD.',
        category: 'it-hardware',
        unitOfMeasurement: 'unit',
        referenceUnitPricePaise: 6500000,
        currency: 'INR',
        gstRate: 18,
        hsnSacCode: '84713010',
        preferredSuppliers: [supplierAcme._id],
        reorderLevel: 5,
        isActive: true,
      },
      summary
    );

    await findOrCreateProduct(
      {
        name: '27" IPS Monitor (Demo)',
        sku: 'SKU-DEMO-MON27',
        description: 'Demo 27-inch QHD monitor for workstations.',
        category: 'peripherals',
        unitOfMeasurement: 'unit',
        referenceUnitPricePaise: 2150000,
        currency: 'INR',
        gstRate: 18,
        hsnSacCode: '85285200',
        preferredSuppliers: [supplierAcme._id],
        reorderLevel: 10,
        isActive: true,
      },
      summary
    );

    await findOrCreateProduct(
      {
        name: 'Ergonomic Office Chair (Demo)',
        sku: 'SKU-DEMO-CHR01',
        description: 'Demo mesh ergonomic chair with lumbar support.',
        category: 'furniture',
        unitOfMeasurement: 'unit',
        referenceUnitPricePaise: 1250000,
        currency: 'INR',
        gstRate: 18,
        hsnSacCode: '94013000',
        preferredSuppliers: [supplierNexus._id],
        reorderLevel: 8,
        isActive: true,
      },
      summary
    );

    await findOrCreateProduct(
      {
        name: 'A4 Copier Paper Box (Demo)',
        sku: 'SKU-DEMO-PPR01',
        description: 'Demo box of 5 reams (2500 sheets) 80gsm A4 paper.',
        category: 'office-supplies',
        unitOfMeasurement: 'box',
        referenceUnitPricePaise: 145000,
        currency: 'INR',
        gstRate: 12,
        hsnSacCode: '48025690',
        preferredSuppliers: [supplierNexus._id],
        reorderLevel: 20,
        isActive: true,
      },
      summary
    );

    // 5. Sample Department Budgets (INR paise: e.g. 500000000 = ₹50,00,000.00)
    const fyStart = new Date('2026-04-01T00:00:00.000Z');
    const fyEnd = new Date('2027-03-31T23:59:59.999Z');

    const budgetIT = await findOrCreateBudget(
      {
        department: deptIT._id,
        name: 'IT Infrastructure FY2026-27 (Demo)',
        fiscalPeriod: 'FY2026-27',
        allocatedAmountPaise: 500000000,
        committedAmountPaise: 0,
        spentAmountPaise: 0,
        currency: 'INR',
        startDate: fyStart,
        endDate: fyEnd,
        status: BUDGET_STATUS.ACTIVE,
        notes: 'Demonstration budget allocation for IT department.',
      },
      summary
    );

    await findOrCreateBudget(
      {
        department: deptOps._id,
        name: 'Operations Supplies FY2026-27 (Demo)',
        fiscalPeriod: 'FY2026-27',
        allocatedAmountPaise: 250000000,
        committedAmountPaise: 0,
        spentAmountPaise: 0,
        currency: 'INR',
        startDate: fyStart,
        endDate: fyEnd,
        status: BUDGET_STATUS.ACTIVE,
        notes: 'Demonstration budget allocation for Operations department.',
      },
      summary
    );

    await findOrCreateBudget(
      {
        department: deptFin._id,
        name: 'Finance Software & Audit FY2026-27 (Demo)',
        fiscalPeriod: 'FY2026-27',
        allocatedAmountPaise: 150000000,
        committedAmountPaise: 0,
        spentAmountPaise: 0,
        currency: 'INR',
        startDate: fyStart,
        endDate: fyEnd,
        status: BUDGET_STATUS.ACTIVE,
        notes: 'Demonstration budget allocation for Finance department.',
      },
      summary
    );

    // 6. Optional reconciled Phase 2 demonstration workflow records (enabled when SEED_INCLUDE_WORKFLOWS=true)
    if (String(process.env.SEED_INCLUDE_WORKFLOWS || '').toLowerCase() === 'true') {
      mongoose.set('transactionAsyncLocalStorage', true);
      await mongoose.connection.transaction(async () => {
        const demoLaptop = await Product.findOne({ sku: 'SKU-DEMO-LAP14' });
        const demoChair = await Product.findOne({ sku: 'SKU-DEMO-CHR01' });
        const demoProc = await User.findOne({ email: 'procurement@smartprocure.local' });
        const demoEmp = await User.findOne({ email: 'employee@smartprocure.local' });
        const demoFin = await User.findOne({ email: 'finance@smartprocure.local' });

        if (demoLaptop && demoChair && demoProc && demoEmp && demoFin && budgetIT) {
          // Low-stock demo inventory item
          await Inventory.findOneAndUpdate(
            { product: demoChair._id, warehouseLocation: 'MAIN' },
            {
              $setOnInsert: {
                product: demoChair._id,
                warehouseLocation: 'MAIN',
                availableQuantity: 3,
                reservedQuantity: 0,
                damagedQuantity: 0,
                reorderLevel: 8,
                stockStatus: INVENTORY_STOCK_STATUS.LOW_STOCK,
                lastStockUpdateAt: new Date(),
              },
            },
            { upsert: true, returnDocument: 'after' }
          );

          const existingDemoPr = await PurchaseRequest.findOne({ requestNumber: 'PR-DEMO-2026-0001' });
          if (!existingDemoPr) {
            const lineCalc = calculateDocumentTotals({
              items: [{ quantity: 2, unitPricePaise: 6500000, gstRatePercent: 18 }],
              shippingChargesPaise: 0,
            });
            const pr = await PurchaseRequest.create({
              requestNumber: 'PR-DEMO-2026-0001',
              requestedBy: demoEmp._id,
              department: deptIT._id,
              title: 'Engineering Laptops (Demo)',
              businessJustification: 'Demonstration reconciled workflow request.',
              items: [
                {
                  product: demoLaptop._id,
                  description: demoLaptop.name,
                  unitOfMeasurement: 'unit',
                  quantity: 2,
                  estimatedUnitPricePaise: 6500000,
                  estimatedLineTotalPaise: 13000000,
                },
              ],
              currency: 'INR',
              estimatedTotalPaise: 13000000,
              priority: 'medium',
              requiredDeliveryDate: new Date('2027-02-15T00:00:00.000Z'),
              status: PURCHASE_REQUEST_STATUS.ORDERED,
              assignedApprover: demoManager._id,
              budget: budgetIT._id,
              reservedAmountPaise: 0,
              submittedAt: new Date(),
              approvedAt: new Date(),
              orderedAt: new Date(),
            });

            const qtn = await Quotation.create({
              quotationNumber: 'QTN-DEMO-2026-0001',
              supplier: supplierAcme._id,
              purchaseRequest: pr._id,
              items: [
                {
                  product: demoLaptop._id,
                  description: demoLaptop.name,
                  unitOfMeasurement: 'unit',
                  quantity: 2,
                  unitPricePaise: 6500000,
                  discountPaise: 0,
                  gstRate: 18,
                  taxAmountPaise: lineCalc.items[0].taxAmountPaise,
                  lineTotalPaise: lineCalc.items[0].lineTotalPaise,
                },
              ],
              subtotalPaise: lineCalc.subtotalPaise,
              taxTotalPaise: lineCalc.taxTotalPaise,
              totalAmountPaise: lineCalc.grandTotalPaise,
              currency: 'INR',
              estimatedDeliveryDays: 5,
              paymentTerms: 'net_30',
              validUntil: new Date('2027-03-01T00:00:00.000Z'),
              status: QUOTATION_STATUS.SELECTED,
              submittedAt: new Date(),
              selectedAt: new Date(),
              createdBy: demoProc._id,
            });

            const demoAddr = {
              recipientName: 'Smart Procurement HQ (Demo)',
              line1: '100 Tech Park',
              city: 'Bengaluru',
              state: 'Karnataka',
              postalCode: '560001',
              country: 'India',
            };

            const po = await PurchaseOrder.create({
              orderNumber: 'PO-DEMO-2026-0001',
              purchaseRequest: pr._id,
              selectedQuotation: qtn._id,
              supplier: supplierAcme._id,
              supplierSnapshot: {
                companyName: supplierAcme.companyName,
                supplierCode: supplierAcme.supplierCode,
                gstin: supplierAcme.gstin,
                email: supplierAcme.email,
              },
              department: deptIT._id,
              items: [
                {
                  product: demoLaptop._id,
                  skuSnapshot: demoLaptop.sku,
                  nameSnapshot: demoLaptop.name,
                  unitOfMeasurement: 'unit',
                  quantity: 2,
                  deliveredQuantity: 2,
                  unitPricePaise: 6500000,
                  taxableAmountPaise: lineCalc.subtotalPaise,
                  gstRate: 18,
                  taxAmountPaise: lineCalc.taxTotalPaise,
                  lineTotalPaise: lineCalc.grandTotalPaise,
                },
              ],
              subtotalPaise: lineCalc.subtotalPaise,
              taxTotalPaise: lineCalc.taxTotalPaise,
              shippingChargesPaise: 0,
              grandTotalPaise: lineCalc.grandTotalPaise,
              currency: 'INR',
              deliveryAddressSnapshot: demoAddr,
              billingAddressSnapshot: demoAddr,
              expectedDeliveryDate: new Date('2027-02-15T00:00:00.000Z'),
              status: PURCHASE_ORDER_STATUS.DELIVERED,
              budget: budgetIT._id,
              budgetReservedAmountPaise: lineCalc.grandTotalPaise - 5000000,
              createdBy: demoProc._id,
              approvedBy: demoFin._id,
              approvedAt: new Date(),
              sentAt: new Date(),
              confirmedAt: new Date(),
              deliveredAt: new Date(),
            });

            const grn = await GoodsReceipt.create({
              receiptNumber: 'GRN-DEMO-2026-0001',
              purchaseOrder: po._id,
              supplier: supplierAcme._id,
              items: [
                {
                  product: demoLaptop._id,
                  description: demoLaptop.name,
                  orderedQuantity: 2,
                  receivedQuantity: 2,
                  acceptedQuantity: 2,
                  rejectedQuantity: 0,
                },
              ],
              receivedBy: demoProc._id,
              warehouseLocation: 'MAIN',
              status: GOODS_RECEIPT_STATUS.RECEIVED,
              inventoryUpdated: true,
            });

            await Inventory.findOneAndUpdate(
              { product: demoLaptop._id, warehouseLocation: 'MAIN' },
              {
                $setOnInsert: {
                  product: demoLaptop._id,
                  warehouseLocation: 'MAIN',
                  availableQuantity: 2,
                  reservedQuantity: 0,
                  damagedQuantity: 0,
                  reorderLevel: 5,
                  stockStatus: INVENTORY_STOCK_STATUS.LOW_STOCK,
                  lastStockUpdateAt: new Date(),
                },
              },
              { upsert: true }
            );

            const inv = await Invoice.create({
              supplierInvoiceNumber: 'ACME-DEMO-INV-001',
              internalInvoiceNumber: 'INV-DEMO-2026-0001',
              supplier: supplierAcme._id,
              purchaseOrder: po._id,
              goodsReceipts: [grn._id],
              items: [
                {
                  product: demoLaptop._id,
                  description: demoLaptop.name,
                  quantity: 2,
                  unitPricePaise: 6500000,
                  gstRate: 18,
                  taxAmountPaise: lineCalc.taxTotalPaise,
                  lineTotalPaise: lineCalc.grandTotalPaise,
                },
              ],
              invoiceDate: new Date(),
              dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
              subtotalPaise: lineCalc.subtotalPaise,
              taxTotalPaise: lineCalc.taxTotalPaise,
              grandTotalPaise: lineCalc.grandTotalPaise,
              amountPaidPaise: 5000000,
              outstandingAmountPaise: lineCalc.grandTotalPaise - 5000000,
              currency: 'INR',
              status: INVOICE_STATUS.PARTIALLY_PAID,
              threeWayMatchStatus: THREE_WAY_MATCH_STATUS.MATCHED,
              createdBy: demoFin._id,
            });

            await Payment.create({
              paymentReference: 'PAY-DEMO-2026-0001',
              supplier: supplierAcme._id,
              invoice: inv._id,
              purchaseOrder: po._id,
              amountPaise: 5000000,
              currency: 'INR',
              paymentMethod: 'neft',
              transactionReference: 'DEMO-UTR-0001',
              paymentDate: new Date(),
              status: PAYMENT_STATUS.COMPLETED,
              recordedBy: demoFin._id,
              remarks: 'Demo partial payment record.',
            });

            // Reconcile demo budget to match committed + spent exactly
            await Budget.findByIdAndUpdate(budgetIT._id, {
              $inc: {
                spentAmountPaise: 5000000,
                committedAmountPaise: lineCalc.grandTotalPaise - 5000000,
              },
            });

            await Notification.create({
              recipient: demoFin._id,
              title: 'Demo Invoice Partially Paid',
              message: 'INV-DEMO-2026-0001 has a remaining balance awaiting final settlement.',
              type: NOTIFICATION_TYPES.PAYMENT_UPDATE,
              relatedEntityType: ENTITY_TYPES.INVOICE,
              relatedEntityId: inv._id,
            });

            await AuditLog.create({
              actor: demoFin._id,
              actorRole: ROLES.FINANCE_OFFICER,
              action: AUDIT_ACTIONS.PAYMENT_RECORD,
              entityType: ENTITY_TYPES.INVOICE,
              entityId: inv._id.toString(),
              metadata: { demoSeed: true, amountPaise: 5000000 },
            });
          }
        }
      });
    }

    console.info('[seed] Completed idempotent development seeding.');
    console.info('[seed] Summary:', JSON.stringify(summary));
  } finally {
    await disconnectDB();
  }
}

runSeed().catch((err) => {
  console.error(`[seed] Failed: ${err?.message || 'Unknown error'}`);
  process.exit(1);
});
