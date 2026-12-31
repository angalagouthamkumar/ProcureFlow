import { body } from 'express-validator';
import {
  handleValidationErrors,
  rejectUnexpectedBodyFields,
} from '../middleware/validationMiddleware.js';

export const adjustInventoryValidator = [
  rejectUnexpectedBodyFields(['quantityDelta', 'reorderLevel', 'reason']),
  body('quantityDelta')
    .optional()
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        throw new Error('quantityDelta must be a finite number.');
      }
      return true;
    }),
  body('reorderLevel')
    .optional()
    .custom((val) => {
      if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
        throw new Error('reorderLevel must be a non-negative number.');
      }
      return true;
    }),
  body('reason')
    .trim()
    .notEmpty()
    .withMessage('A documented reason is required for inventory adjustments.')
    .isLength({ min: 3, max: 500 }),
  handleValidationErrors,
];
