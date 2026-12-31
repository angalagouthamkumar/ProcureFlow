import { Router } from 'express';
import {
  listQuotations,
  createQuotation,
  getQuotationById,
  downloadQuotationDocument,
  updateQuotation,
  submitQuotation,
  selectQuotation,
  rejectQuotation,
  compareQuotations,
} from '../controllers/quotationController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { authorize } from '../middleware/roleMiddleware.js';
import { validateObjectIdParam } from '../middleware/validationMiddleware.js';
import { createDocumentUploader } from '../middleware/uploadMiddleware.js';
import {
  createQuotationValidator,
  updateQuotationValidator,
  rejectQuotationValidator,
} from '../validators/quotationValidator.js';
import { PERMISSION_MATRIX, ROLES } from '../utils/constants.js';

const router = Router();
const uploadQuotationPdf = createDocumentUploader('quotations', 'document');

router.use(authenticate);

// Static route before parameterized /:id routes
router.get(
  '/compare/:purchaseRequestId',
  authorize(...PERMISSION_MATRIX.quotations.manage, ROLES.FINANCE_OFFICER, ROLES.MANAGER),
  validateObjectIdParam('purchaseRequestId'),
  compareQuotations
);

router.get('/', authorize(...PERMISSION_MATRIX.quotations.read), listQuotations);
router.post(
  '/',
  authorize(...PERMISSION_MATRIX.quotations.create),
  uploadQuotationPdf,
  createQuotationValidator,
  createQuotation
);
router.get('/:id', authorize(...PERMISSION_MATRIX.quotations.read), validateObjectIdParam('id'), getQuotationById);
router.get(
  '/:id/document',
  authorize(...PERMISSION_MATRIX.quotations.read),
  validateObjectIdParam('id'),
  downloadQuotationDocument
);
router.patch(
  '/:id',
  authorize(...PERMISSION_MATRIX.quotations.create),
  validateObjectIdParam('id'),
  uploadQuotationPdf,
  updateQuotationValidator,
  updateQuotation
);
router.post(
  '/:id/submit',
  authorize(...PERMISSION_MATRIX.quotations.create),
  validateObjectIdParam('id'),
  submitQuotation
);
router.post(
  '/:id/select',
  authorize(...PERMISSION_MATRIX.quotations.manage),
  validateObjectIdParam('id'),
  selectQuotation
);
router.post(
  '/:id/reject',
  authorize(...PERMISSION_MATRIX.quotations.manage),
  validateObjectIdParam('id'),
  rejectQuotationValidator,
  rejectQuotation
);

export default router;
