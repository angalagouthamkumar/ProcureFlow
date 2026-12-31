import { Router } from 'express';
import {
  listAuditLogs,
  getAuditLogById,
} from '../controllers/auditLogController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requireAdmin } from '../middleware/roleMiddleware.js';
import { validateObjectIdParam } from '../middleware/validationMiddleware.js';

const router = Router();

// Strictly admin-only read access; NO update or delete routes exist
router.use(authenticate, requireAdmin);

router.get('/', listAuditLogs);
router.get('/:id', validateObjectIdParam('id'), getAuditLogById);

export default router;
