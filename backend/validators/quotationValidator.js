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

export const createQuotationAllowedFields = [
  'purchaseRequest',
  'supplier',
  'items',
  'shippingChargesPaise',
  'currency',
  'deliveryTerms',
  'estimatedDeliveryDays',
  'paymentTerms',
  'validUntil',
  'notes',
];

export const updateQuotationAllowedFields = [
  'items',
  'shippingChargesPaise',
  'deliveryTerms',
  'estimatedDeliveryDays',
  'paymentTerms',
  'validUntil',
  'notes',
];

const quotationItemValidators = [
  body('items').isArray({ min: 1, max: 100 }).withMessage('items must be a non-empty array.'),
  body('items.*.product').optional({ nullable: true }).isMongoId(),
  body('items.*.description').trim().notEmpty().isLength({ max: 300 }),
  body('items.*.unitOfMeasurement').optional().isIn(UNITS_OF_MEASUREMENT),
  body('items.*.quantity').custom((val) => {
    const num = Number(val);
    if (!Number.isFinite(num) || num <= 0) throw new Error('Quantity must be greater than zero.');
    return true;
  }),
  body('items.*.unitPricePaise').custom((val) => {
    if (typeof val !== 'number' || !Number.isSafeInteger(val) || val < 0) {
      throw new Error('unitPricePaise must be a non-negative integer in paise.');
    }
    return true;
  }),
  body('items.*.discountPaise')
    .optional()
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isSafeInteger(val) || val < 0) {
        throw new Error('discountPaise must be a non-negative integer in paise.');
      }
      return true;
    }),
  body('items.*.gstRate')
    .optional()
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isFinite(val) || val < 0 || val > 100) {
        throw new Error('gstRate must be between 0 and 100.');
      }
      return true;
    }),
];

export const createQuotationValidator = [
  rejectUnexpectedBodyFields(createQuotationAllowedFields),
  body('purchaseRequest').notEmpty().isMongoId().withMessage('Valid purchaseRequest ID is required.'),
  body('supplier').optional({ nullable: true }).isMongoId().withMessage('supplier must be a valid ObjectId.'),
  ...quotationItemValidators,
  body('shippingChargesPaise')
    .optional()
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isSafeInteger(val) || val < 0) {
        throw new Error('shippingChargesPaise must be a non-negative integer in paise.');
      }
      return true;
    }),
  body('currency').optional().trim().toUpperCase().isIn(SUPPORTED_CURRENCIES),
  body('deliveryTerms').optional({ nullable: true }).trim().isLength({ max: 300 }),
  body('estimatedDeliveryDays').isInt({ min: 0, max: 365 }).toInt(),
  body('paymentTerms').optional().isIn(PAYMENT_TERMS),
  body('validUntil').notEmpty().isISO8601().withMessage('Valid ISO validUntil date is required.'),
  body('notes').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  handleValidationErrors,
];

export const updateQuotationValidator = [
  rejectUnexpectedBodyFields(updateQuotationAllowedFields),
  body('items').optional().isArray({ min: 1, max: 100 }),
  body('items.*.product').optional({ nullable: true }).isMongoId(),
  body('items.*.description').optional().trim().isLength({ min: 1, max: 300 }),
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
  body('deliveryTerms').optional({ nullable: true }).trim().isLength({ max: 300 }),
  body('estimatedDeliveryDays').optional().isInt({ min: 0, max: 365 }).toInt(),
  body('paymentTerms').optional().isIn(PAYMENT_TERMS),
  body('validUntil').optional().isISO8601(),
  body('notes').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  handleValidationErrors,
];

export const rejectQuotationValidator = [
  rejectUnexpectedBodyFields(['reason'], { optional: true }),
  body('reason').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  handleValidationErrors,
];
