import { body } from 'express-validator';
import { PAYMENT_METHOD_VALUES } from '../utils/constants.js';
import {
  handleValidationErrors,
  rejectUnexpectedBodyFields,
} from '../middleware/validationMiddleware.js';

export const createPaymentValidator = [
  rejectUnexpectedBodyFields([
    'invoice',
    'amountPaise',
    'paymentMethod',
    'transactionReference',
    'paymentDate',
    'remarks',
  ]),
  body('invoice').notEmpty().isMongoId().withMessage('Valid invoice ID is required.'),
  body('amountPaise').custom((val) => {
    if (typeof val !== 'number' || !Number.isSafeInteger(val) || val <= 0) {
      throw new Error('amountPaise must be a positive safe integer in minor units (paise).');
    }
    return true;
  }),
  body('paymentMethod').notEmpty().isIn(PAYMENT_METHOD_VALUES),
  body('transactionReference').trim().notEmpty().withMessage('External transaction reference is required.').isLength({ max: 120 }),
  body('paymentDate').optional().isISO8601(),
  body('remarks').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  handleValidationErrors,
];

export const reversePaymentValidator = [
  rejectUnexpectedBodyFields(['reason']),
  body('reason').trim().notEmpty().withMessage('Reversal reason is required.').isLength({ min: 5, max: 1000 }),
  handleValidationErrors,
];
