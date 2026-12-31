import { Router } from 'express';
import {
  listProducts,
  createProduct,
  getProductById,
  updateProduct,
  updateProductStatus,
  deleteProduct,
} from '../controllers/productController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { authorize } from '../middleware/roleMiddleware.js';
import { validateObjectIdParam } from '../middleware/validationMiddleware.js';
import {
  createProductValidator,
  updateProductValidator,
  updateProductStatusValidator,
} from '../validators/productValidator.js';
import { PERMISSION_MATRIX } from '../utils/constants.js';

const router = Router();

router.use(authenticate);

router.get('/', authorize(...PERMISSION_MATRIX.products.read), listProducts);
router.get('/:id', authorize(...PERMISSION_MATRIX.products.read), validateObjectIdParam('id'), getProductById);
router.post('/', authorize(...PERMISSION_MATRIX.products.manage), createProductValidator, createProduct);
router.patch(
  '/:id',
  authorize(...PERMISSION_MATRIX.products.manage),
  validateObjectIdParam('id'),
  updateProductValidator,
  updateProduct
);
router.patch(
  '/:id/status',
  authorize(...PERMISSION_MATRIX.products.manage),
  validateObjectIdParam('id'),
  updateProductStatusValidator,
  updateProductStatus
);
router.delete('/:id', authorize(...PERMISSION_MATRIX.products.manage), validateObjectIdParam('id'), deleteProduct);

export default router;
