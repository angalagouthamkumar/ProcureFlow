import { Router } from 'express';
import {
  listPurchaseOrders,
  createPurchaseOrder,
  getPurchaseOrderById,
  updatePurchaseOrder,
  submitPurchaseOrder,
  approvePurchaseOrder,
  sendPurchaseOrder,
  confirmPurchaseOrder,
  shipPurchaseOrder,
  cancelPurchaseOrder,
  completePurchaseOrder,
  downloadPurchaseOrderPdf,
} from '../controllers/purchaseOrderController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { authorize } from '../middleware/roleMiddleware.js';
import { validateObjectIdParam } from '../middleware/validationMiddleware.js';
import {
  createPurchaseOrderValidator,
  updatePurchaseOrderValidator,
  shipPurchaseOrderValidator,
  poActionCommentsValidator,
} from '../validators/purchaseOrderValidator.js';
import { PERMISSION_MATRIX, ROLES } from '../utils/constants.js';

const router = Router();

router.use(authenticate);

const readRoles = [...PERMISSION_MATRIX.purchaseOrders.read, ROLES.SUPPLIER];
const manageRoles = PERMISSION_MATRIX.purchaseOrders.manage;
const approveRoles = PERMISSION_MATRIX.purchaseOrders.approve;

router.get('/', authorize(...readRoles), listPurchaseOrders);
router.post('/', authorize(...manageRoles), createPurchaseOrderValidator, createPurchaseOrder);
router.get('/:id/pdf', authorize(...readRoles), validateObjectIdParam('id'), downloadPurchaseOrderPdf);
router.get('/:id', authorize(...readRoles), validateObjectIdParam('id'), getPurchaseOrderById);
router.patch('/:id', authorize(...manageRoles), validateObjectIdParam('id'), updatePurchaseOrderValidator, updatePurchaseOrder);
router.post('/:id/submit', authorize(...manageRoles), validateObjectIdParam('id'), poActionCommentsValidator, submitPurchaseOrder);
router.post('/:id/approve', authorize(...approveRoles), validateObjectIdParam('id'), poActionCommentsValidator, approvePurchaseOrder);
router.post('/:id/send', authorize(...manageRoles), validateObjectIdParam('id'), poActionCommentsValidator, sendPurchaseOrder);
router.post('/:id/confirm', authorize(ROLES.SUPPLIER, ROLES.ADMIN), validateObjectIdParam('id'), poActionCommentsValidator, confirmPurchaseOrder);
router.post('/:id/ship', authorize(ROLES.SUPPLIER, ROLES.ADMIN), validateObjectIdParam('id'), shipPurchaseOrderValidator, shipPurchaseOrder);
router.post('/:id/cancel', authorize(...manageRoles), validateObjectIdParam('id'), poActionCommentsValidator, cancelPurchaseOrder);
router.post('/:id/complete', authorize(...manageRoles), validateObjectIdParam('id'), poActionCommentsValidator, completePurchaseOrder);

export default router;
