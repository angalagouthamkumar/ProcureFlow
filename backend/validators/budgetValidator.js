import { body } from 'express-validator';
import {
  BUDGET_STATUS_VALUES,
  SUPPORTED_CURRENCIES,
  REGEX_PATTERNS,
} from '../utils/constants.js';
import {
  handleValidationErrors,
  rejectUnexpectedBodyFields,
} from '../middleware/validationMiddleware.js';

// Note: committedAmountPaise and spentAmountPaise are intentionally excluded
// from CRUD payloads to prevent unauthorized financial tampering.
export const createBudgetAllowedFields = [
  'department',
  'name',
  'fiscalPeriod',
  'allocatedAmountPaise',
  'currency',
  'startDate',
  'endDate',
  'status',
  'notes',
];

export const updateBudgetAllowedFields = [
  'name',
  'fiscalPeriod',
  'allocatedAmountPaise',
  'currency',
  'startDate',
  'endDate',
  'status',
  'notes',
];

export const createBudgetValidator = [
  rejectUnexpectedBodyFields(createBudgetAllowedFields),
  body('department')
    .notEmpty()
    .withMessage('Department is required.')
    .isMongoId()
    .withMessage('Department must be a valid ObjectId.'),
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Budget name is required.')
    .isLength({ min: 2, max: 140 }),
  body('fiscalPeriod')
    .trim()
    .notEmpty()
    .withMessage('Fiscal period is required.')
    .toUpperCase()
    .matches(REGEX_PATTERNS.FISCAL_PERIOD)
    .withMessage('Fiscal period must match formats like FY2026-27, 2026-Q1, 2026-04, or 2026.'),
  body('allocatedAmountPaise')
    .notEmpty()
    .withMessage('allocatedAmountPaise is required.')
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isSafeInteger(val) || val < 0) {
        throw new Error('allocatedAmountPaise must be a non-negative safe integer in minor units (paise).');
      }
      return true;
    }),
  body('currency')
    .optional()
    .trim()
    .toUpperCase()
    .isIn(SUPPORTED_CURRENCIES),
  body('startDate')
    .notEmpty()
    .withMessage('Start date is required.')
    .isISO8601()
    .withMessage('Start date must be a valid ISO 8601 date.'),
  body('endDate')
    .notEmpty()
    .withMessage('End date is required.')
    .isISO8601()
    .withMessage('End date must be a valid ISO 8601 date.')
    .custom((endDate, { req }) => {
      if (req.body.startDate && new Date(endDate) <= new Date(req.body.startDate)) {
        throw new Error('End date must be after start date.');
      }
      return true;
    }),
  body('status').optional().isIn(BUDGET_STATUS_VALUES),
  body('notes').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  handleValidationErrors,
];

export const updateBudgetValidator = [
  rejectUnexpectedBodyFields(updateBudgetAllowedFields),
  body('name').optional().trim().isLength({ min: 2, max: 140 }),
  body('fiscalPeriod')
    .optional()
    .trim()
    .toUpperCase()
    .matches(REGEX_PATTERNS.FISCAL_PERIOD)
    .withMessage('Fiscal period must match formats like FY2026-27, 2026-Q1, 2026-04, or 2026.'),
  body('allocatedAmountPaise')
    .optional()
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isSafeInteger(val) || val < 0) {
        throw new Error('allocatedAmountPaise must be a non-negative safe integer in minor units (paise).');
      }
      return true;
    }),
  body('currency').optional().trim().toUpperCase().isIn(SUPPORTED_CURRENCIES),
  body('startDate').optional().isISO8601().withMessage('Start date must be a valid ISO 8601 date.'),
  body('endDate').optional().isISO8601().withMessage('End date must be a valid ISO 8601 date.'),
  body('status').optional().isIn(BUDGET_STATUS_VALUES),
  body('notes').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  handleValidationErrors,
];
