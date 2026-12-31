import { body } from 'express-validator';
import {
  SUPPLIER_STATUS_VALUES,
  PAYMENT_TERMS,
  REGEX_PATTERNS,
} from '../utils/constants.js';
import {
  handleValidationErrors,
  rejectUnexpectedBodyFields,
} from '../middleware/validationMiddleware.js';

export const createSupplierAllowedFields = [
  'supplierCode',
  'companyName',
  'contactPerson',
  'email',
  'phone',
  'website',
  'address',
  'country',
  'gstin',
  'pan',
  'categories',
  'paymentTerms',
  'estimatedLeadTimeDays',
  'rating',
];

export const updateSupplierAdminAllowedFields = [
  'companyName',
  'contactPerson',
  'email',
  'phone',
  'website',
  'address',
  'country',
  'gstin',
  'pan',
  'categories',
  'paymentTerms',
  'estimatedLeadTimeDays',
  'rating',
];

export const updateSupplierSelfAllowedFields = [
  'contactPerson',
  'phone',
  'website',
  'address',
];

export const updateSupplierStatusAllowedFields = ['status'];

function isIndiaValue(country) {
  if (!country) return true;
  const normalized = String(country).trim().toLowerCase();
  return normalized === 'india' || normalized === 'in';
}

const addressFieldValidators = [
  body('address').optional().isObject().withMessage('Address must be an object.'),
  body('address.line1').optional().trim().isLength({ max: 200 }),
  body('address.line2').optional().trim().isLength({ max: 200 }),
  body('address.city').optional().trim().isLength({ max: 100 }),
  body('address.state').optional().trim().isLength({ max: 100 }),
  body('address.postalCode').optional().trim().isLength({ max: 20 }),
];

export const createSupplierValidator = [
  rejectUnexpectedBodyFields(createSupplierAllowedFields),
  body('supplierCode')
    .optional({ values: 'falsy' })
    .trim()
    .toUpperCase()
    .matches(REGEX_PATTERNS.CODE)
    .withMessage('Supplier code must be 2-30 characters (A-Z, 0-9, -, _).'),
  body('companyName')
    .trim()
    .notEmpty()
    .withMessage('Company name is required.')
    .isLength({ min: 2, max: 160 })
    .withMessage('Company name must be between 2 and 160 characters.'),
  body('contactPerson')
    .trim()
    .notEmpty()
    .withMessage('Contact person is required.')
    .isLength({ max: 120 }),
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required.')
    .isEmail()
    .withMessage('Please provide a valid email address.')
    .isLength({ max: 254 })
    .normalizeEmail({ gmail_remove_dots: false }),
  body('phone')
    .trim()
    .notEmpty()
    .withMessage('Phone number is required.')
    .matches(REGEX_PATTERNS.PHONE)
    .withMessage('Please provide a valid phone number.'),
  body('website')
    .optional({ nullable: true, values: 'falsy' })
    .trim()
    .isURL({ protocols: ['http', 'https'], require_protocol: true })
    .withMessage('Website must be a valid http:// or https:// URL.'),
  ...addressFieldValidators,
  body('country').optional().trim().isLength({ max: 80 }),
  body('gstin')
    .optional({ nullable: true, values: 'falsy' })
    .trim()
    .toUpperCase()
    .custom((val, { req }) => {
      if (isIndiaValue(req.body.country) && !REGEX_PATTERNS.GSTIN.test(val)) {
        throw new Error('Invalid Indian GSTIN format.');
      }
      return true;
    }),
  body('pan')
    .optional({ nullable: true, values: 'falsy' })
    .trim()
    .toUpperCase()
    .custom((val, { req }) => {
      if (isIndiaValue(req.body.country) && !REGEX_PATTERNS.PAN.test(val)) {
        throw new Error('Invalid Indian PAN format.');
      }
      return true;
    }),
  body('categories')
    .optional()
    .isArray({ max: 25 })
    .withMessage('Categories must be an array of up to 25 items.'),
  body('categories.*')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 1, max: 80 }),
  body('paymentTerms')
    .optional()
    .isIn(PAYMENT_TERMS)
    .withMessage(`Payment terms must be one of: ${PAYMENT_TERMS.join(', ')}.`),
  body('estimatedLeadTimeDays')
    .optional()
    .isInt({ min: 0, max: 365 })
    .withMessage('Estimated lead time must be an integer between 0 and 365 days.')
    .toInt(),
  body('rating')
    .optional()
    .isFloat({ min: 0, max: 5 })
    .withMessage('Rating must be between 0 and 5.')
    .toFloat(),
  handleValidationErrors,
];

export const updateSupplierValidator = [
  body('companyName')
    .optional()
    .trim()
    .isLength({ min: 2, max: 160 }),
  body('contactPerson')
    .optional()
    .trim()
    .isLength({ min: 1, max: 120 }),
  body('email')
    .optional()
    .trim()
    .isEmail()
    .normalizeEmail({ gmail_remove_dots: false }),
  body('phone')
    .optional()
    .trim()
    .matches(REGEX_PATTERNS.PHONE)
    .withMessage('Please provide a valid phone number.'),
  body('website')
    .optional({ nullable: true, values: 'falsy' })
    .trim()
    .isURL({ protocols: ['http', 'https'], require_protocol: true })
    .withMessage('Website must be a valid http:// or https:// URL.'),
  ...addressFieldValidators,
  body('country').optional().trim().isLength({ max: 80 }),
  body('gstin')
    .optional({ nullable: true, values: 'falsy' })
    .trim()
    .toUpperCase()
    .matches(REGEX_PATTERNS.GSTIN)
    .withMessage('Invalid Indian GSTIN format.'),
  body('pan')
    .optional({ nullable: true, values: 'falsy' })
    .trim()
    .toUpperCase()
    .matches(REGEX_PATTERNS.PAN)
    .withMessage('Invalid Indian PAN format.'),
  body('categories')
    .optional()
    .isArray({ max: 25 })
    .withMessage('Categories must be an array of up to 25 items.'),
  body('paymentTerms')
    .optional()
    .isIn(PAYMENT_TERMS),
  body('estimatedLeadTimeDays')
    .optional()
    .isInt({ min: 0, max: 365 })
    .toInt(),
  body('rating')
    .optional()
    .isFloat({ min: 0, max: 5 })
    .toFloat(),
  handleValidationErrors,
];

export const updateSupplierStatusValidator = [
  rejectUnexpectedBodyFields(updateSupplierStatusAllowedFields),
  body('status')
    .notEmpty()
    .withMessage('Status is required.')
    .isIn(SUPPLIER_STATUS_VALUES)
    .withMessage(`Status must be one of: ${SUPPLIER_STATUS_VALUES.join(', ')}.`),
  handleValidationErrors,
];
