import { Router } from 'express';
import {
  listUsers,
  createUser,
  getUserById,
  updateUser,
  updateUserStatus,
  updateUserRole,
  deleteUser,
} from '../controllers/userController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requireAdmin } from '../middleware/roleMiddleware.js';
import { validateObjectIdParam } from '../middleware/validationMiddleware.js';
import {
  createUserValidator,
  updateUserValidator,
  updateUserStatusValidator,
  updateUserRoleValidator,
} from '../validators/userValidator.js';

const router = Router();

router.use(authenticate, requireAdmin);

router.get('/', listUsers);
router.post('/', createUserValidator, createUser);
router.get('/:id', validateObjectIdParam('id'), getUserById);
router.patch('/:id', validateObjectIdParam('id'), updateUserValidator, updateUser);
router.patch('/:id/status', validateObjectIdParam('id'), updateUserStatusValidator, updateUserStatus);
router.patch('/:id/role', validateObjectIdParam('id'), updateUserRoleValidator, updateUserRole);
router.delete('/:id', validateObjectIdParam('id'), deleteUser);

export default router;
