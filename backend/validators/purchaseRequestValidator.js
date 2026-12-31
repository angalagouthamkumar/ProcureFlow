import { body } from 'express-validator';
import {
  PURCHASE_REQUEST_PRIORITY_VALUES,
  SUPPORTED_CURRENCIES,
  UNITS_OF_MEASUREMENT,
} from '../utils/constants.js';
import {
  handleValidationErrors,
  rejectUnexpectedBodyFields,
} from '../middleware/validationMiddleware.js';

export const createPurchaseRequestAllowedFields = [
  'title',
  'department',
  'businessJustification',
  'items',
  'priority',
  'requiredDeliveryDate',
  'currency',
  'acknowledgeDuplicate',
];

export const updatePurchaseRequestAllowedFields = [
  'title',
  'businessJustification',
  'items',
  'priority',
  'requiredDeliveryDate',
  'currency',
  'acknowledgeDuplicate',
];

const itemValidators = [
  body('items')
    .isArray({ min: 1, max: 100 })
    .withMessage('items must be a non-empty array (max 100 items).'),
  body('items.*.product')
    .optional({ nullable: true })
    .isMongoId()
    .withMessage('Item product must be a valid ObjectId.'),
  body('items.*.description')
    .optional()
    .trim()
    .isLength({ min: 1, max: 300 })
    .withMessage('Item description cannot exceed 300 characters.'),
  body('items.*.unitOfMeasurement')
    .optional()
    .isIn(UNITS_OF_MEASUREMENT)
    .withMessage('Invalid unit of measurement.'),
  body('items.*.quantity')
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) {
        throw new Error('Item quantity must be a positive number.');
      }
      if (Math.abs(val * 1000 - Math.round(val * 1000)) > 1e-6) {
        throw new Error('Item quantity supports at most 3 decimal places.');
      }
      return true;
    }),
  body('items.*.estimatedUnitPricePaise')
    .optional()
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isSafeInteger(val) || val < 0) {
        throw new Error('estimatedUnitPricePaise must be a non-negative integer in paise.');
      }
      return true;
    }),
  body('items.*.notes').optional({ nullable: true }).trim().isLength({ max: 500 }),
];

export const createPurchaseRequestValidator = [
  rejectUnexpectedBodyFields(createPurchaseRequestAllowedFields),
  body('title')
    .trim()
    .notEmpty()
    .withMessage('Title is required.')
    .isLength({ min: 3, max: 160 }),
  body('department')
    .optional({ nullable: true })
    .isMongoId()
    .withMessage('Department must be a valid ObjectId.'),
  body('businessJustification')
    .trim()
    .notEmpty()
    .withMessage('Business justification is required.')
    .isLength({ min: 5, max: 2000 }),
  ...itemValidators,
  body('priority').optional().isIn(PURCHASE_REQUEST_PRIORITY_VALUES),
  body('requiredDeliveryDate')
    .notEmpty()
    .withMessage('requiredDeliveryDate is required.')
    .isISO8601()
    .withMessage('requiredDeliveryDate must be a valid ISO 8601 date.'),
  body('currency').optional().trim().toUpperCase().isIn(SUPPORTED_CURRENCIES),
  body('acknowledgeDuplicate').optional().isBoolean(),
  handleValidationErrors,
];

export const updatePurchaseRequestValidator = [
  rejectUnexpectedBodyFields(updatePurchaseRequestAllowedFields),
  body('title').optional().trim().isLength({ min: 3, max: 160 }),
  body('businessJustification').optional().trim().isLength({ min: 5, max: 2000 }),
  body('items').optional().isArray({ min: 1, max: 100 }),
  body('items.*.product').optional({ nullable: true }).isMongoId(),
  body('items.*.description').optional().trim().isLength({ min: 1, max: 300 }),
  body('items.*.unitOfMeasurement').optional().isIn(UNITS_OF_MEASUREMENT),
  body('items.*.quantity')
    .optional()
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) {
        throw new Error('Item quantity must be a positive number.');
      }
      return true;
    }),
  body('items.*.estimatedUnitPricePaise')
    .optional()
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isSafeInteger(val) || val < 0) {
        throw new Error('estimatedUnitPricePaise must be a non-negative integer in paise.');
      }
      return true;
    }),
  body('priority').optional().isIn(PURCHASE_REQUEST_PRIORITY_VALUES),
  body('requiredDeliveryDate').optional().isISO8601(),
  body('currency').optional().trim().toUpperCase().isIn(SUPPORTED_CURRENCIES),
  body('acknowledgeDuplicate').optional().isBoolean(),
  handleValidationErrors,
];

export const approvePurchaseRequestValidator = [
  rejectUnexpectedBodyFields(['budgetId', 'comments'], { optional: true }),
  body('budgetId').optional({ nullable: true }).isMongoId().withMessage('budgetId must be a valid ObjectId.'),
  body('comments').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  handleValidationErrors,
];

export const rejectPurchaseRequestValidator = [
  rejectUnexpectedBodyFields(['reason']),
  body('reason')
    .trim()
    .notEmpty()
    .withMessage('Rejection reason is required.')
    .isLength({ min: 3, max: 1000 }),
  handleValidationErrors,
];

export const cancelPurchaseRequestValidator = [
  rejectUnexpectedBodyFields(['reason'], { optional: true }),
  body('reason').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  handleValidationErrors,
];
