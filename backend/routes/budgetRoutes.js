import { Router } from 'express';
import {
  listBudgets,
  createBudget,
  getBudgetById,
  updateBudget,
  deleteBudget,
} from '../controllers/budgetController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { authorize } from '../middleware/roleMiddleware.js';
import { validateObjectIdParam } from '../middleware/validationMiddleware.js';
import {
  createBudgetValidator,
  updateBudgetValidator,
} from '../validators/budgetValidator.js';
import { PERMISSION_MATRIX } from '../utils/constants.js';

const router = Router();

router.use(authenticate);

const budgetReadRoles = [
  ...PERMISSION_MATRIX.budgets.readAll,
  ...PERMISSION_MATRIX.budgets.readDepartment,
];
const budgetManageRoles = PERMISSION_MATRIX.budgets.manage;

router.get('/', authorize(...budgetReadRoles), listBudgets);
router.get('/:id', authorize(...budgetReadRoles), validateObjectIdParam('id'), getBudgetById);
router.post('/', authorize(...budgetManageRoles), createBudgetValidator, createBudget);
router.patch(
  '/:id',
  authorize(...budgetManageRoles),
  validateObjectIdParam('id'),
  updateBudgetValidator,
  updateBudget
);
router.delete('/:id', authorize(...budgetManageRoles), validateObjectIdParam('id'), deleteBudget);

export default router;
