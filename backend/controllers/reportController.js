import { ApiError, sendPaginated } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination } from '../utils/queryHelpers.js';
import {
  MAX_EXPORT_ROWS,
  buildCsvString,
  buildSimpleReportPdfBuffer,
  generateReportDataset,
} from '../services/reportService.js';

function createReportHandler(reportType) {
  return asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const dataset = await generateReportDataset(reportType, req.query, req.auth, { limit, skip });
    return sendPaginated(res, {
      message: `${dataset.title} retrieved successfully.`,
      items: dataset.rows,
      page,
      limit,
      total: dataset.total,
    });
  });
}

export const getPurchaseRequestReport = createReportHandler('purchase-requests');
export const getPurchaseOrderReport = createReportHandler('purchase-orders');
export const getSupplierReport = createReportHandler('suppliers');
export const getSpendingReport = createReportHandler('spending');
export const getInventoryReport = createReportHandler('inventory');
export const getBudgetReport = createReportHandler('budgets');
export const getInvoiceReport = createReportHandler('invoices');
export const getPaymentReport = createReportHandler('payments');

/**
 * GET /api/v1/reports/export?type=purchase-orders&format=csv|pdf
 */
export const exportReport = asyncHandler(async (req, res) => {
  const reportType = String(req.query.type || '').trim().toLowerCase();
  const format = String(req.query.format || 'csv').trim().toLowerCase();

  if (!reportType) {
    throw ApiError.badRequest('Query parameter "type" is required for export.');
  }
  if (!['csv', 'pdf'].includes(format)) {
    throw ApiError.badRequest('Query parameter "format" must be "csv" or "pdf".');
  }

  const dataset = await generateReportDataset(reportType, req.query, req.auth, {
    limit: format === 'pdf' ? 500 : MAX_EXPORT_ROWS,
    skip: 0,
  });

  const safeDate = new Date().toISOString().slice(0, 10);
  const safeBase = `${reportType.replace(/[^a-z0-9-]/g, '')}-${safeDate}`;

  if (format === 'csv') {
    const csv = buildCsvString(dataset.columns, dataset.rows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeBase}.csv"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(csv);
  }

  const pdfBuffer = await buildSimpleReportPdfBuffer(dataset.title, dataset.columns, dataset.rows);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeBase}.pdf"`);
  res.setHeader('Content-Length', String(pdfBuffer.length));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.end(pdfBuffer);
});
