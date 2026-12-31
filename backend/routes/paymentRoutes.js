import { Router } from 'express';
import {
  listPayments,
  recordPayment,
  getPaymentById,
  reversePayment,
} from '../controllers/paymentController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { authorize } from '../middleware/roleMiddleware.js';
import { validateObjectIdParam } from '../middleware/validationMiddleware.js';
import {
  createPaymentValidator,
  reversePaymentValidator,
} from '../validators/paymentValidator.js';
import { PERMISSION_MATRIX } from '../utils/constants.js';

const router = Router();

router.use(authenticate);

router.get('/', authorize(...PERMISSION_MATRIX.payments.read), listPayments);
router.post('/', authorize(...PERMISSION_MATRIX.payments.manage), createPaymentValidator, recordPayment);
router.get('/:id', authorize(...PERMISSION_MATRIX.payments.read), validateObjectIdParam('id'), getPaymentById);
router.post(
  '/:id/reverse',
  authorize(...PERMISSION_MATRIX.payments.manage),
  validateObjectIdParam('id'),
  reversePaymentValidator,
  reversePayment
);

export default router;
