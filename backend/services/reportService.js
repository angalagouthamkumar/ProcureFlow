import PDFDocument from 'pdfkit';
import PurchaseRequest from '../models/PurchaseRequest.js';
import PurchaseOrder from '../models/PurchaseOrder.js';
import Supplier from '../models/Supplier.js';
import Inventory from '../models/Inventory.js';
import Budget from '../models/Budget.js';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import { ApiError } from '../utils/apiResponse.js';
import { paiseToRupeesString } from '../utils/calculateTotals.js';
import { ROLES } from '../utils/constants.js';
import { isValidObjectId } from '../utils/queryHelpers.js';

export const MAX_EXPORT_ROWS = 5000;

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) before RFC-4180 CSV quoting.
 */
export function sanitizeCsvCell(value) {
  if (value === null || value === undefined) return '""';
  let str = value instanceof Date ? value.toISOString() : String(value);
  if (/^(?:[\t\r\n]|\s*[=+\-@])/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildCsvString(columns, rows) {
  const headerLine = columns.map((c) => sanitizeCsvCell(c.header)).join(',');
  const dataLines = rows.map((row) =>
    columns.map((c) => sanitizeCsvCell(c.accessor(row))).join(',')
  );
  return [headerLine, ...dataLines].join('\r\n');
}

export function buildSimpleReportPdfBuffer(title, columns, rows) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30, bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.font('Helvetica-Bold').fontSize(14).fillColor('#0f172a').text(title, 30, 30);
    doc.font('Helvetica').fontSize(8).fillColor('#6b7280').text(
      `Generated: ${new Date().toISOString()} | Rows: ${Math.min(rows.length, 500)}`,
      30,
      50
    );

    const colWidth = Math.floor(780 / Math.max(1, columns.length));
    let y = 72;

    const drawHeader = () => {
      doc.rect(30, y, 780, 20).fill('#1e3a5f');
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#ffffff');
      columns.forEach((col, i) => {
        doc.text(col.header, 34 + i * colWidth, y + 6, { width: colWidth - 6, ellipsis: true });
      });
      y += 20;
    };

    drawHeader();
    rows.slice(0, 500).forEach((row, rIdx) => {
      doc.font('Helvetica').fontSize(7);
      const values = columns.map(col => String(col.accessor(row) ?? ''));
      const height = Math.max(16, ...values.map(value => doc.heightOfString(value, { width: colWidth - 6 }) + 8));
      if (y + height > 560) {
        doc.addPage();
        y = 30;
        drawHeader();
      }
      if (rIdx % 2 === 1) doc.rect(30, y, 780, height).fill('#f8fafc');
      doc.font('Helvetica').fontSize(7).fillColor('#1f2937');
      columns.forEach((col, i) => {
        const val = values[i];
        doc.text(val === null || val === undefined ? '' : String(val), 34 + i * colWidth, y + 4, {
          width: colWidth - 6,
          ellipsis: true,
        });
      });
      y += height;
    });

    doc.end();
  });
}

function buildDateFilter(query, field) {
  const f = {};
  if (query.fromDate) {
    const d = new Date(String(query.fromDate));
    if (Number.isNaN(d.getTime())) throw ApiError.badRequest('Invalid fromDate.');
    f.$gte = d;
  }
  if (query.toDate) {
    const d = new Date(String(query.toDate));
    if (Number.isNaN(d.getTime())) throw ApiError.badRequest('Invalid toDate.');
    f.$lte = d;
  }
  return Object.keys(f).length > 0 ? { [field]: f } : {};
}

export async function generateReportDataset(reportType, query, auth, { limit = 50, skip = 0 } = {}) {
  const isManager = auth.role === ROLES.MANAGER;
  if (isManager && reportType !== 'inventory' && !auth.departmentId) throw ApiError.forbidden('Department assignment required.');
  const scopedDept = isManager ? auth.departmentId : query.department;
  if (scopedDept && !isValidObjectId(String(scopedDept))) {
    throw ApiError.badRequest('Invalid department filter ID.');
  }
  if (query.supplier && !isValidObjectId(String(query.supplier))) {
    throw ApiError.badRequest('Invalid supplier filter ID.');
  }

  switch (reportType) {
    case 'purchase-requests': {
      const filter = { ...buildDateFilter(query, 'createdAt') };
      if (scopedDept) filter.department = scopedDept;
      if (query.status) filter.status = String(query.status);
      const [rows, total] = await Promise.all([
        PurchaseRequest.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .populate('department', 'name code')
          .populate('requestedBy', 'name email')
          .lean(),
        PurchaseRequest.countDocuments(filter),
      ]);
      const columns = [
        { header: 'Request #', accessor: (r) => r.requestNumber },
        { header: 'Title', accessor: (r) => r.title },
        { header: 'Department', accessor: (r) => r.department?.name || '' },
        { header: 'Requester', accessor: (r) => r.requestedBy?.name || '' },
        { header: 'Priority', accessor: (r) => r.priority },
        { header: 'Status', accessor: (r) => r.status },
        { header: 'Currency', accessor: (r) => r.currency },
        { header: 'Estimated', accessor: (r) => paiseToRupeesString(r.estimatedTotalPaise || 0) },
        { header: 'Created At', accessor: (r) => r.createdAt?.toISOString?.() || '' },
      ];
      return { title: 'Purchase Requests Report', dateField: 'createdAt', columns, rows, total };
    }

    case 'purchase-orders': {
      const filter = { ...buildDateFilter(query, 'createdAt') };
      if (scopedDept) filter.department = scopedDept;
      if (query.supplier) filter.supplier = query.supplier;
      if (query.status) filter.status = String(query.status);
      const [rows, total] = await Promise.all([
        PurchaseOrder.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .populate('department', 'name code')
          .populate('supplier', 'companyName supplierCode')
          .lean(),
        PurchaseOrder.countDocuments(filter),
      ]);
      const columns = [
        { header: 'PO #', accessor: (r) => r.orderNumber },
        { header: 'Supplier', accessor: (r) => r.supplierSnapshot?.companyName || r.supplier?.companyName || '' },
        { header: 'Department', accessor: (r) => r.department?.name || '' },
        { header: 'Status', accessor: (r) => r.status },
        { header: 'Currency', accessor: (r) => r.currency },
        { header: 'Grand Total', accessor: (r) => paiseToRupeesString(r.grandTotalPaise || 0) },
        { header: 'Expected Delivery', accessor: (r) => r.expectedDeliveryDate?.toISOString?.().slice(0, 10) || '' },
        { header: 'Created At', accessor: (r) => r.createdAt?.toISOString?.() || '' },
      ];
      return { title: 'Purchase Orders Report', dateField: 'createdAt', columns, rows, total };
    }

    case 'suppliers': {
      if (isManager) throw ApiError.forbidden('Managers cannot access global supplier reports.');
      const filter = {};
      if (query.status) filter.status = String(query.status);
      const [rows, total] = await Promise.all([
        Supplier.find(filter).sort({ companyName: 1 }).skip(skip).limit(limit).lean(),
        Supplier.countDocuments(filter),
      ]);
      const columns = [
        { header: 'Code', accessor: (r) => r.supplierCode },
        { header: 'Company', accessor: (r) => r.companyName },
        { header: 'Status', accessor: (r) => r.status },
        { header: 'Rating', accessor: (r) => r.rating },
        { header: 'Lead Time (d)', accessor: (r) => r.estimatedLeadTimeDays },
        { header: 'Total Orders', accessor: (r) => r.totalOrders },
        { header: 'Completed', accessor: (r) => r.completedOrders },
        { header: 'Delayed', accessor: (r) => r.delayedOrders },
      ];
      return { title: 'Supplier Performance Report', dateField: 'createdAt', columns, rows, total };
    }

    case 'inventory': {
      const filter = {};
      if (query.stockStatus) filter.stockStatus = String(query.stockStatus);
      const [rows, total] = await Promise.all([
        Inventory.find(filter)
          .sort({ stockStatus: 1, availableQuantity: 1 })
          .skip(skip)
          .limit(limit)
          .populate('product', 'name sku category unitOfMeasurement')
          .lean(),
        Inventory.countDocuments(filter),
      ]);
      const columns = [
        { header: 'SKU', accessor: (r) => r.product?.sku || '' },
        { header: 'Product', accessor: (r) => r.product?.name || '' },
        { header: 'Location', accessor: (r) => r.warehouseLocation },
        { header: 'Available', accessor: (r) => r.availableQuantity },
        { header: 'Reserved', accessor: (r) => r.reservedQuantity },
        { header: 'Damaged', accessor: (r) => r.damagedQuantity },
        { header: 'Reorder Level', accessor: (r) => r.reorderLevel },
        { header: 'Status', accessor: (r) => r.stockStatus },
      ];
      return { title: 'Inventory & Low-Stock Report', dateField: 'lastStockUpdateAt', columns, rows, total };
    }

    case 'budgets':
    case 'spending': {
      const filter = {};
      if (scopedDept) filter.department = scopedDept;
      if (query.status) filter.status = String(query.status);
      const [rows, total] = await Promise.all([
        Budget.find(filter)
          .sort({ fiscalPeriod: -1, name: 1 })
          .skip(skip)
          .limit(limit)
          .populate('department', 'name code')
          .lean(),
        Budget.countDocuments(filter),
      ]);
      const columns = [
        { header: 'Department', accessor: (r) => r.department?.name || '' },
        { header: 'Budget Name', accessor: (r) => r.name },
        { header: 'Period', accessor: (r) => r.fiscalPeriod },
        { header: 'Currency', accessor: (r) => r.currency },
        { header: 'Allocated', accessor: (r) => paiseToRupeesString(r.allocatedAmountPaise || 0) },
        { header: 'Committed', accessor: (r) => paiseToRupeesString(r.committedAmountPaise || 0) },
        { header: 'Spent', accessor: (r) => paiseToRupeesString(r.spentAmountPaise || 0) },
        {
          header: 'Remaining',
          accessor: (r) =>
            paiseToRupeesString(
              Math.max(0, (r.allocatedAmountPaise || 0) - (r.committedAmountPaise || 0) - (r.spentAmountPaise || 0))
            ),
        },
        { header: 'Status', accessor: (r) => r.status },
      ];
      return {
        title: reportType === 'spending' ? 'Department Spending Report' : 'Budget Utilization Report',
        dateField: 'startDate',
        columns,
        rows,
        total,
      };
    }

    case 'invoices': {
      if (isManager) throw ApiError.forbidden('Managers cannot access invoice reports.');
      const filter = { ...buildDateFilter(query, 'invoiceDate') };
      if (query.supplier) filter.supplier = query.supplier;
      if (query.status) filter.status = String(query.status);
      const [rows, total] = await Promise.all([
        Invoice.find(filter)
          .sort({ invoiceDate: -1 })
          .skip(skip)
          .limit(limit)
          .populate('supplier', 'companyName')
          .populate('purchaseOrder', 'orderNumber')
          .lean(),
        Invoice.countDocuments(filter),
      ]);
      const columns = [
        { header: 'Internal #', accessor: (r) => r.internalInvoiceNumber },
        { header: 'Supplier Inv #', accessor: (r) => r.supplierInvoiceNumber },
        { header: 'Supplier', accessor: (r) => r.supplier?.companyName || '' },
        { header: 'PO #', accessor: (r) => r.purchaseOrder?.orderNumber || '' },
        { header: 'Status', accessor: (r) => r.status },
        { header: 'Match Status', accessor: (r) => r.threeWayMatchStatus },
        { header: 'Currency', accessor: (r) => r.currency },
        { header: 'Total', accessor: (r) => paiseToRupeesString(r.grandTotalPaise || 0) },
        { header: 'Outstanding', accessor: (r) => paiseToRupeesString(r.outstandingAmountPaise || 0) },
      ];
      return { title: 'Invoices Report', dateField: 'invoiceDate', columns, rows, total };
    }

    case 'payments': {
      if (isManager) throw ApiError.forbidden('Managers cannot access payment reports.');
      const filter = { ...buildDateFilter(query, 'paymentDate') };
      if (query.supplier) filter.supplier = query.supplier;
      if (query.status) filter.status = String(query.status);
      const [rows, total] = await Promise.all([
        Payment.find(filter)
          .sort({ paymentDate: -1 })
          .skip(skip)
          .limit(limit)
          .populate('supplier', 'companyName')
          .populate('invoice', 'internalInvoiceNumber')
          .populate('purchaseOrder', 'orderNumber')
          .lean(),
        Payment.countDocuments(filter),
      ]);
      const columns = [
        { header: 'Payment Ref', accessor: (r) => r.paymentReference },
        { header: 'Supplier', accessor: (r) => r.supplier?.companyName || '' },
        { header: 'Invoice #', accessor: (r) => r.invoice?.internalInvoiceNumber || '' },
        { header: 'PO #', accessor: (r) => r.purchaseOrder?.orderNumber || '' },
        { header: 'Method', accessor: (r) => r.paymentMethod },
        { header: 'Currency', accessor: (r) => r.currency },
        { header: 'Amount', accessor: (r) => paiseToRupeesString(r.amountPaise || 0) },
        { header: 'Status', accessor: (r) => r.status },
        { header: 'Payment Date', accessor: (r) => r.paymentDate?.toISOString?.().slice(0, 10) || '' },
      ];
      return { title: 'Payments Report', dateField: 'paymentDate', columns, rows, total };
    }

    default:
      throw ApiError.badRequest(
        `Unsupported report type "${reportType}". Valid types: purchase-requests, purchase-orders, suppliers, spending, inventory, budgets, invoices, payments.`
      );
  }
}
