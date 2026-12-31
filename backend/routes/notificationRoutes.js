import { Router } from 'express';
import {
  listNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
} from '../controllers/notificationController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { validateObjectIdParam } from '../middleware/validationMiddleware.js';

const router = Router();

router.use(authenticate);

// Static routes before parameterized routes
router.get('/unread-count', getUnreadCount);
router.patch('/read-all', markAllAsRead);
router.get('/', listNotifications);
router.patch('/:id/read', validateObjectIdParam('id'), markAsRead);

export default router;
