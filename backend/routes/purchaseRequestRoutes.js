import { Router } from 'express';
import {
  listPurchaseRequests,
  listPendingApprovals,
  createPurchaseRequest,
  getPurchaseRequestById,
  updatePurchaseRequest,
  submitPurchaseRequest,
  approvePurchaseRequest,
  rejectPurchaseRequest,
  cancelPurchaseRequest,
} from '../controllers/purchaseRequestController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { authorize } from '../middleware/roleMiddleware.js';
import { validateObjectIdParam } from '../middleware/validationMiddleware.js';
import {
  createPurchaseRequestValidator,
  updatePurchaseRequestValidator,
  approvePurchaseRequestValidator,
  rejectPurchaseRequestValidator,
  cancelPurchaseRequestValidator,
} from '../validators/purchaseRequestValidator.js';
import { PERMISSION_MATRIX } from '../utils/constants.js';

const router = Router();

router.use(authenticate);

// Static routes registered before parameterized /:id routes
router.get(
  '/pending-approvals',
  authorize(...PERMISSION_MATRIX.purchaseRequests.approveDepartment),
  listPendingApprovals
);

router.get('/', authorize(...PERMISSION_MATRIX.purchaseRequests.read), listPurchaseRequests);
router.post('/', authorize(...PERMISSION_MATRIX.purchaseRequests.create), createPurchaseRequestValidator, createPurchaseRequest);
router.get('/:id', authorize(...PERMISSION_MATRIX.purchaseRequests.read), validateObjectIdParam('id'), getPurchaseRequestById);
router.patch(
  '/:id',
  authorize(...PERMISSION_MATRIX.purchaseRequests.create),
  validateObjectIdParam('id'),
  updatePurchaseRequestValidator,
  updatePurchaseRequest
);
router.post(
  '/:id/submit',
  authorize(...PERMISSION_MATRIX.purchaseRequests.create),
  validateObjectIdParam('id'),
  submitPurchaseRequest
);
router.post(
  '/:id/approve',
  authorize(...PERMISSION_MATRIX.purchaseRequests.approveDepartment),
  validateObjectIdParam('id'),
  approvePurchaseRequestValidator,
  approvePurchaseRequest
);
router.post(
  '/:id/reject',
  authorize(...PERMISSION_MATRIX.purchaseRequests.approveDepartment),
  validateObjectIdParam('id'),
  rejectPurchaseRequestValidator,
  rejectPurchaseRequest
);
router.post(
  '/:id/cancel',
  authorize(...PERMISSION_MATRIX.purchaseRequests.create),
  validateObjectIdParam('id'),
  cancelPurchaseRequestValidator,
  cancelPurchaseRequest
);

export default router;
