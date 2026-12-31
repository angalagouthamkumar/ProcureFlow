import { body } from 'express-validator';
import { SUPPORTED_CURRENCIES } from '../utils/constants.js';
import {
  handleValidationErrors,
  rejectUnexpectedBodyFields,
} from '../middleware/validationMiddleware.js';

export const createInvoiceAllowedFields = [
  'supplierInvoiceNumber',
  'purchaseOrder',
  'goodsReceipts',
  'items',
  'invoiceDate',
  'dueDate',
  'shippingChargesPaise',
  'currency',
];

export const updateInvoiceAllowedFields = [
  'supplierInvoiceNumber',
  'goodsReceipts',
  'items',
  'invoiceDate',
  'dueDate',
  'shippingChargesPaise',
];

const invoiceItemValidators = [
  body('items').isArray({ min: 1, max: 100 }).withMessage('items must be a non-empty array.'),
  body('items.*.product').optional({ nullable: true }).isMongoId(),
  body('items.*.description').trim().notEmpty().isLength({ max: 300 }),
  body('items.*.quantity').custom((v) => Number.isFinite(Number(v)) && Number(v) > 0),
  body('items.*.unitPricePaise').custom(
    (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
  ),
  body('items.*.discountPaise')
    .optional()
    .custom((v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0),
  body('items.*.gstRate')
    .optional()
    .custom((v) => typeof v === 'number' && v >= 0 && v <= 100),
];

export const createInvoiceValidator = [
  rejectUnexpectedBodyFields(createInvoiceAllowedFields),
  body('supplierInvoiceNumber').trim().notEmpty().isLength({ min: 2, max: 60 }),
  body('purchaseOrder').notEmpty().isMongoId().withMessage('Valid purchaseOrder ID is required.'),
  body('goodsReceipts').optional().isArray({ max: 50 }),
  body('goodsReceipts.*').optional().isMongoId(),
  ...invoiceItemValidators,
  body('invoiceDate').notEmpty().isISO8601(),
  body('dueDate').notEmpty().isISO8601().custom((dueDate, { req }) => {
    if (req.body.invoiceDate && new Date(dueDate) < new Date(req.body.invoiceDate)) {
      throw new Error('Payment due date cannot be before invoice date.');
    }
    return true;
  }),
  body('shippingChargesPaise')
    .optional()
    .custom((v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0),
  body('currency').optional().trim().toUpperCase().isIn(SUPPORTED_CURRENCIES),
  handleValidationErrors,
];

export const updateInvoiceValidator = [
  rejectUnexpectedBodyFields(updateInvoiceAllowedFields),
  body('supplierInvoiceNumber').optional().trim().isLength({ min: 2, max: 60 }),
  body('goodsReceipts').optional().isArray({ max: 50 }),
  body('items').optional().isArray({ min: 1, max: 100 }),
  body('invoiceDate').optional().isISO8601(),
  body('dueDate').optional().isISO8601(),
  body('shippingChargesPaise')
    .optional()
    .custom((v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0),
  handleValidationErrors,
];

export const matchInvoiceValidator = [
  rejectUnexpectedBodyFields(['override', 'overrideReason'], { optional: true }),
  body('override').optional().isBoolean().toBoolean(),
  body('overrideReason').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  handleValidationErrors,
];

export const rejectInvoiceValidator = [
  rejectUnexpectedBodyFields(['reason']),
  body('reason').trim().notEmpty().withMessage('Rejection reason is required.').isLength({ min: 3, max: 1000 }),
  handleValidationErrors,
];
