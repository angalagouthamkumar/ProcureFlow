import { body } from 'express-validator';
import {
  PAYMENT_TERMS,
  SUPPORTED_CURRENCIES,
  UNITS_OF_MEASUREMENT,
} from '../utils/constants.js';
import {
  handleValidationErrors,
  rejectUnexpectedBodyFields,
} from '../middleware/validationMiddleware.js';

const addressValidators = (prefix) => [
  body(prefix).isObject().withMessage(`${prefix} is required.`),
  body(`${prefix}.recipientName`).optional().trim().isLength({ max: 160 }),
  body(`${prefix}.line1`).trim().notEmpty().isLength({ max: 200 }),
  body(`${prefix}.line2`).optional().trim().isLength({ max: 200 }),
  body(`${prefix}.city`).trim().notEmpty().isLength({ max: 100 }),
  body(`${prefix}.state`).trim().notEmpty().isLength({ max: 100 }),
  body(`${prefix}.postalCode`).trim().notEmpty().isLength({ max: 20 }),
  body(`${prefix}.country`).optional().trim().isLength({ max: 80 }),
  body(`${prefix}.gstin`).optional().trim().toUpperCase().isLength({ max: 20 }),
];

export const createPurchaseOrderAllowedFields = [
  'purchaseRequest',
  'selectedQuotation',
  'supplier',
  'department',
  'items',
  'shippingChargesPaise',
  'currency',
  'deliveryAddressSnapshot',
  'billingAddressSnapshot',
  'expectedDeliveryDate',
  'paymentTerms',
  'notes',
  'isInterState',
];

export const updatePurchaseOrderAllowedFields = [
  'deliveryAddressSnapshot',
  'billingAddressSnapshot',
  'expectedDeliveryDate',
  'paymentTerms',
  'notes',
  'shippingChargesPaise',
  'items',
];

export const createPurchaseOrderValidator = [
  rejectUnexpectedBodyFields(createPurchaseOrderAllowedFields),
  body('purchaseRequest').notEmpty().isMongoId().withMessage('Valid purchaseRequest ID is required.'),
  body('selectedQuotation').optional({ nullable: true }).isMongoId(),
  body('supplier').optional({ nullable: true }).isMongoId(),
  body('department').optional({ nullable: true }).isMongoId(),
  body('items').optional().isArray({ min: 1, max: 100 }),
  body('items.*.product').optional({ nullable: true }).isMongoId(),
  body('items.*.description').optional().trim().isLength({ max: 300 }),
  body('items.*.nameSnapshot').optional().trim().isLength({ max: 200 }),
  body('items.*.unitOfMeasurement').optional().isIn(UNITS_OF_MEASUREMENT),
  body('items.*.quantity').optional().custom((val) => Number.isFinite(val) && val > 0),
  body('items.*.unitPricePaise')
    .optional()
    .custom((val) => typeof val === 'number' && Number.isSafeInteger(val) && val >= 0),
  body('items.*.discountPaise')
    .optional()
    .custom((val) => typeof val === 'number' && Number.isSafeInteger(val) && val >= 0),
  body('items.*.gstRate')
    .optional()
    .custom((val) => typeof val === 'number' && val >= 0 && val <= 100),
  body('shippingChargesPaise')
    .optional()
    .custom((val) => typeof val === 'number' && Number.isSafeInteger(val) && val >= 0),
  body('currency').optional().trim().toUpperCase().isIn(SUPPORTED_CURRENCIES),
  ...addressValidators('deliveryAddressSnapshot'),
  ...addressValidators('billingAddressSnapshot'),
  body('expectedDeliveryDate').notEmpty().isISO8601(),
  body('paymentTerms').optional().isIn(PAYMENT_TERMS),
  body('notes').optional({ nullable: true }).trim().isLength({ max: 2000 }),
  body('isInterState').optional().isBoolean(),
  handleValidationErrors,
];

export const updatePurchaseOrderValidator = [
  rejectUnexpectedBodyFields(updatePurchaseOrderAllowedFields),
  body('expectedDeliveryDate').optional().isISO8601(),
  body('paymentTerms').optional().isIn(PAYMENT_TERMS),
  body('notes').optional({ nullable: true }).trim().isLength({ max: 2000 }),
  body('shippingChargesPaise')
    .optional()
    .custom((val) => typeof val === 'number' && Number.isSafeInteger(val) && val >= 0),
  body('items').optional().isArray({ min: 1, max: 100 }),
  handleValidationErrors,
];

export const shipPurchaseOrderValidator = [
  rejectUnexpectedBodyFields(['carrier', 'trackingNumber', 'estimatedArrivalDate', 'notes']),
  body('carrier').trim().notEmpty().isLength({ max: 120 }),
  body('trackingNumber').trim().notEmpty().isLength({ max: 120 }),
  body('estimatedArrivalDate').optional({ nullable: true }).isISO8601(),
  body('notes').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  handleValidationErrors,
];

export const poActionCommentsValidator = [
  rejectUnexpectedBodyFields(['comments', 'reason', 'exceptionReason'], { optional: true }),
  body('comments').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  body('reason').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  body('exceptionReason').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  handleValidationErrors,
];
