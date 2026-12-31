import { Router } from 'express';
import {
  listDepartments,
  createDepartment,
  getDepartmentById,
  updateDepartment,
  deleteDepartment,
} from '../controllers/departmentController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { authorize, requireAdmin } from '../middleware/roleMiddleware.js';
import { validateObjectIdParam } from '../middleware/validationMiddleware.js';
import {
  createDepartmentValidator,
  updateDepartmentValidator,
} from '../validators/departmentValidator.js';
import { PERMISSION_MATRIX } from '../utils/constants.js';

const router = Router();

router.use(authenticate);

router.get('/', authorize(...PERMISSION_MATRIX.departments.read), listDepartments);
router.get('/:id', authorize(...PERMISSION_MATRIX.departments.read), validateObjectIdParam('id'), getDepartmentById);
router.post('/', requireAdmin, createDepartmentValidator, createDepartment);
router.patch('/:id', requireAdmin, validateObjectIdParam('id'), updateDepartmentValidator, updateDepartment);
router.delete('/:id', requireAdmin, validateObjectIdParam('id'), deleteDepartment);

export default router;
