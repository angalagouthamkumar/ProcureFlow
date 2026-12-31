import { Router } from 'express';
import {
  listInvoices,
  createInvoice,
  getInvoiceById,
  downloadInvoiceDocument,
  updateInvoice,
  submitInvoice,
  matchInvoice,
  approveInvoice,
  rejectInvoice,
} from '../controllers/invoiceController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { authorize } from '../middleware/roleMiddleware.js';
import { validateObjectIdParam } from '../middleware/validationMiddleware.js';
import { createDocumentUploader } from '../middleware/uploadMiddleware.js';
import {
  createInvoiceValidator,
  updateInvoiceValidator,
  matchInvoiceValidator,
  rejectInvoiceValidator,
} from '../validators/invoiceValidator.js';
import { PERMISSION_MATRIX, ROLES } from '../utils/constants.js';

const router = Router();
const uploadInvoicePdf = createDocumentUploader('invoices', 'document');

router.use(authenticate);

router.get('/', authorize(...PERMISSION_MATRIX.invoices.read), listInvoices);
router.post(
  '/',
  authorize(...PERMISSION_MATRIX.invoices.create),
  uploadInvoicePdf,
  createInvoiceValidator,
  createInvoice
);
router.get(
  '/:id/document',
  authorize(...PERMISSION_MATRIX.invoices.read),
  validateObjectIdParam('id'),
  downloadInvoiceDocument
);
router.get('/:id', authorize(...PERMISSION_MATRIX.invoices.read), validateObjectIdParam('id'), getInvoiceById);
router.patch(
  '/:id',
  authorize(...PERMISSION_MATRIX.invoices.create),
  validateObjectIdParam('id'),
  uploadInvoicePdf,
  updateInvoiceValidator,
  updateInvoice
);
router.post(
  '/:id/submit',
  authorize(...PERMISSION_MATRIX.invoices.create),
  validateObjectIdParam('id'),
  submitInvoice
);
router.post(
  '/:id/match',
  authorize(...PERMISSION_MATRIX.invoices.manage),
  validateObjectIdParam('id'),
  matchInvoiceValidator,
  matchInvoice
);
router.post(
  '/:id/approve',
  authorize(...PERMISSION_MATRIX.invoices.manage),
  validateObjectIdParam('id'),
  approveInvoice
);
router.post(
  '/:id/reject',
  authorize(...PERMISSION_MATRIX.invoices.manage),
  validateObjectIdParam('id'),
  rejectInvoiceValidator,
  rejectInvoice
);

export default router;
