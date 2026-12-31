import { Router } from 'express';
import {
  getPurchaseRequestReport,
  getPurchaseOrderReport,
  getSupplierReport,
  getSpendingReport,
  getInventoryReport,
  getBudgetReport,
  getInvoiceReport,
  getPaymentReport,
  exportReport,
} from '../controllers/reportController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { authorize } from '../middleware/roleMiddleware.js';
import { PERMISSION_MATRIX } from '../utils/constants.js';

const router = Router();

router.use(authenticate, authorize(...PERMISSION_MATRIX.reports.read));

router.get('/export', exportReport);
router.get('/purchase-requests', getPurchaseRequestReport);
router.get('/purchase-orders', getPurchaseOrderReport);
router.get('/suppliers', getSupplierReport);
router.get('/spending', getSpendingReport);
router.get('/inventory', getInventoryReport);
router.get('/budgets', getBudgetReport);
router.get('/invoices', getInvoiceReport);
router.get('/payments', getPaymentReport);

export default router;
