import { Router } from 'express';
import {
  listSuppliers,
  createSupplier,
  getSupplierById,
  updateSupplier,
  updateSupplierStatus,
  deleteSupplier,
} from '../controllers/supplierController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { authorize } from '../middleware/roleMiddleware.js';
import { validateObjectIdParam } from '../middleware/validationMiddleware.js';
import {
  createSupplierValidator,
  updateSupplierValidator,
  updateSupplierStatusValidator,
} from '../validators/supplierValidator.js';
import { PERMISSION_MATRIX, ROLES } from '../utils/constants.js';

const router = Router();

router.use(authenticate);

const supplierReadRoles = [...PERMISSION_MATRIX.suppliers.read, ROLES.SUPPLIER];
const supplierManageRoles = PERMISSION_MATRIX.suppliers.manage;

router.get('/', authorize(...supplierReadRoles), listSuppliers);
router.get('/:id', authorize(...supplierReadRoles), validateObjectIdParam('id'), getSupplierById);
router.post('/', authorize(...supplierManageRoles), createSupplierValidator, createSupplier);
router.patch(
  '/:id',
  authorize(...supplierManageRoles, ROLES.SUPPLIER),
  validateObjectIdParam('id'),
  updateSupplierValidator,
  updateSupplier
);
router.patch(
  '/:id/status',
  authorize(...supplierManageRoles),
  validateObjectIdParam('id'),
  updateSupplierStatusValidator,
  updateSupplierStatus
);
router.delete('/:id', authorize(...supplierManageRoles), validateObjectIdParam('id'), deleteSupplier);

export default router;
