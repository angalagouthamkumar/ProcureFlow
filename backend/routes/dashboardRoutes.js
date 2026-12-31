import { Router } from 'express';
import {
  getDashboardSummary,
  getMonthlySpending,
  getOrderStatusDistribution,
  getRecentActivity,
  getSupplierPerformance,
  getDepartmentSpending,
  getSmartAlerts,
} from '../controllers/dashboardController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { authorize } from '../middleware/roleMiddleware.js';
import { PERMISSION_MATRIX } from '../utils/constants.js';

const router = Router();

router.use(authenticate, authorize(...PERMISSION_MATRIX.dashboard.read));

router.get('/summary', getDashboardSummary);
router.get('/spending', getMonthlySpending);
router.get('/order-status', getOrderStatusDistribution);
router.get('/recent-activity', getRecentActivity);
router.get('/supplier-performance', getSupplierPerformance);
router.get('/department-spending', getDepartmentSpending);
router.get('/alerts', getSmartAlerts);

export default router;
