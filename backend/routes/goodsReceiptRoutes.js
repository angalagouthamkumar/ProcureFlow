import { Router } from 'express';
import {
  listGoodsReceipts,
  createGoodsReceipt,
  getGoodsReceiptById,
} from '../controllers/goodsReceiptController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { authorize } from '../middleware/roleMiddleware.js';
import { validateObjectIdParam } from '../middleware/validationMiddleware.js';
import { createGoodsReceiptValidator } from '../validators/goodsReceiptValidator.js';
import { PERMISSION_MATRIX } from '../utils/constants.js';

const router = Router();

router.use(authenticate);

router.get('/', authorize(...PERMISSION_MATRIX.goodsReceipts.read), listGoodsReceipts);
router.post('/', authorize(...PERMISSION_MATRIX.goodsReceipts.manage), createGoodsReceiptValidator, createGoodsReceipt);
router.get('/:id', authorize(...PERMISSION_MATRIX.goodsReceipts.read), validateObjectIdParam('id'), getGoodsReceiptById);

export default router;
