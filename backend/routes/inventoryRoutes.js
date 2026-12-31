import { Router } from 'express';
import {
  listInventory,
  listLowStockInventory,
  getInventoryById,
  adjustInventory,
} from '../controllers/inventoryController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { authorize } from '../middleware/roleMiddleware.js';
import { validateObjectIdParam } from '../middleware/validationMiddleware.js';
import { adjustInventoryValidator } from '../validators/inventoryValidator.js';
import { PERMISSION_MATRIX } from '../utils/constants.js';

const router = Router();

router.use(authenticate);

// Static route before parameterized /:id route
router.get('/low-stock', authorize(...PERMISSION_MATRIX.inventory.read), listLowStockInventory);
router.get('/', authorize(...PERMISSION_MATRIX.inventory.read), listInventory);
router.get('/:id', authorize(...PERMISSION_MATRIX.inventory.read), validateObjectIdParam('id'), getInventoryById);
router.post(
  '/:id/adjust',
  authorize(...PERMISSION_MATRIX.inventory.adjust),
  validateObjectIdParam('id'),
  adjustInventoryValidator,
  adjustInventory
);

export default router;
