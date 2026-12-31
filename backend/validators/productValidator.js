import { body } from 'express-validator';
import {
  SUPPORTED_CURRENCIES,
  UNITS_OF_MEASUREMENT,
  REGEX_PATTERNS,
} from '../utils/constants.js';
import {
  handleValidationErrors,
  rejectUnexpectedBodyFields,
} from '../middleware/validationMiddleware.js';

export const createProductAllowedFields = [
  'name',
  'sku',
  'description',
  'category',
  'unitOfMeasurement',
  'referenceUnitPricePaise',
  'currency',
  'gstRate',
  'hsnSacCode',
  'preferredSuppliers',
  'reorderLevel',
  'isActive',
];

export const updateProductAllowedFields = [
  'name',
  'sku',
  'description',
  'category',
  'unitOfMeasurement',
  'referenceUnitPricePaise',
  'currency',
  'gstRate',
  'hsnSacCode',
  'preferredSuppliers',
  'reorderLevel',
  'isActive',
];

export const updateProductStatusAllowedFields = ['isActive'];

function isValidGstPrecision(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0 || num > 100) return false;
  return Math.abs(num * 100 - Math.round(num * 100)) < 1e-6;
}

export const createProductValidator = [
  rejectUnexpectedBodyFields(createProductAllowedFields),
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Product name is required.')
    .isLength({ min: 2, max: 160 }),
  body('sku')
    .trim()
    .notEmpty()
    .withMessage('Product SKU is required.')
    .toUpperCase()
    .matches(REGEX_PATTERNS.CODE)
    .withMessage('SKU must be 2-30 characters (A-Z, 0-9, -, _).'),
  body('description')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 1500 }),
  body('category')
    .trim()
    .notEmpty()
    .withMessage('Category is required.')
    .isLength({ max: 80 }),
  body('unitOfMeasurement')
    .notEmpty()
    .withMessage('Unit of measurement is required.')
    .isIn(UNITS_OF_MEASUREMENT)
    .withMessage(`Unit of measurement must be one of: ${UNITS_OF_MEASUREMENT.join(', ')}.`),
  body('referenceUnitPricePaise')
    .notEmpty()
    .withMessage('referenceUnitPricePaise is required.')
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isSafeInteger(val) || val < 0) {
        throw new Error('referenceUnitPricePaise must be a non-negative safe integer in minor units (paise).');
      }
      return true;
    }),
  body('currency')
    .optional()
    .trim()
    .toUpperCase()
    .isIn(SUPPORTED_CURRENCIES)
    .withMessage(`Currency must be one of: ${SUPPORTED_CURRENCIES.join(', ')}.`),
  body('gstRate')
    .optional()
    .custom((val) => {
      if (typeof val !== 'number' || !isValidGstPrecision(val)) {
        throw new Error('GST rate must be a number between 0 and 100 with at most 2 decimal places.');
      }
      return true;
    }),
  body('hsnSacCode')
    .optional({ nullable: true, values: 'falsy' })
    .trim()
    .matches(REGEX_PATTERNS.HSN_SAC)
    .withMessage('HSN/SAC code must be 4, 6, or 8 digits.'),
  body('preferredSuppliers')
    .optional()
    .isArray({ max: 20 })
    .withMessage('preferredSuppliers must be an array of up to 20 supplier IDs.'),
  body('preferredSuppliers.*')
    .optional()
    .isMongoId()
    .withMessage('Each preferred supplier must be a valid ObjectId.'),
  body('reorderLevel')
    .optional()
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
        throw new Error('reorderLevel must be a non-negative number.');
      }
      return true;
    }),
  body('isActive').optional().isBoolean(),
  handleValidationErrors,
];

export const updateProductValidator = [
  rejectUnexpectedBodyFields(updateProductAllowedFields),
  body('name').optional().trim().isLength({ min: 2, max: 160 }),
  body('sku')
    .optional()
    .trim()
    .toUpperCase()
    .matches(REGEX_PATTERNS.CODE)
    .withMessage('SKU must be 2-30 characters (A-Z, 0-9, -, _).'),
  body('description').optional({ nullable: true }).trim().isLength({ max: 1500 }),
  body('category').optional().trim().isLength({ min: 1, max: 80 }),
  body('unitOfMeasurement').optional().isIn(UNITS_OF_MEASUREMENT),
  body('referenceUnitPricePaise')
    .optional()
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isSafeInteger(val) || val < 0) {
        throw new Error('referenceUnitPricePaise must be a non-negative safe integer in minor units (paise).');
      }
      return true;
    }),
  body('currency').optional().trim().toUpperCase().isIn(SUPPORTED_CURRENCIES),
  body('gstRate')
    .optional()
    .custom((val) => {
      if (typeof val !== 'number' || !isValidGstPrecision(val)) {
        throw new Error('GST rate must be a number between 0 and 100 with at most 2 decimal places.');
      }
      return true;
    }),
  body('hsnSacCode')
    .optional({ nullable: true, values: 'falsy' })
    .trim()
    .matches(REGEX_PATTERNS.HSN_SAC)
    .withMessage('HSN/SAC code must be 4, 6, or 8 digits.'),
  body('preferredSuppliers')
    .optional()
    .isArray({ max: 20 }),
  body('preferredSuppliers.*').optional().isMongoId(),
  body('reorderLevel')
    .optional()
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
        throw new Error('reorderLevel must be a non-negative number.');
      }
      return true;
    }),
  body('isActive').optional().isBoolean(),
  handleValidationErrors,
];

export const updateProductStatusValidator = [
  rejectUnexpectedBodyFields(updateProductStatusAllowedFields),
  body('isActive')
    .notEmpty()
    .withMessage('isActive is required.')
    .isBoolean()
    .withMessage('isActive must be a boolean.'),
  handleValidationErrors,
];
