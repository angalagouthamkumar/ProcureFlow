import { Router } from 'express';
import {
  register,
  login,
  getMe,
  changePassword,
} from '../controllers/authController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import {
  registerValidator,
  loginValidator,
  changePasswordValidator,
} from '../validators/authValidator.js';

export function createAuthRouter({ authRateLimiter } = {}) {
  const router = Router();
  const limitMiddleware = authRateLimiter ? [authRateLimiter] : [];

  router.post('/register', ...limitMiddleware, registerValidator, register);
  router.post('/login', ...limitMiddleware, loginValidator, login);
  router.get('/me', authenticate, getMe);
  router.put('/change-password', ...limitMiddleware, authenticate, changePasswordValidator, changePassword);

  return router;
}

export default createAuthRouter();
