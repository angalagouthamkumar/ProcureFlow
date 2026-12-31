import { body } from 'express-validator';
import {
  handleValidationErrors,
  rejectUnexpectedBodyFields,
} from '../middleware/validationMiddleware.js';

export const createGoodsReceiptValidator = [
  rejectUnexpectedBodyFields([
    'purchaseOrder',
    'items',
    'receiptDate',
    'deliveryNoteNumber',
    'warehouseLocation',
    'inspectionSummary',
  ]),
  body('purchaseOrder').notEmpty().isMongoId().withMessage('Valid purchaseOrder ID is required.'),
  body('items').isArray({ min: 1, max: 100 }).withMessage('items must be a non-empty array.'),
  body('items.*.product').optional({ nullable: true }).isMongoId(),
  body('items.*.description').trim().notEmpty().isLength({ max: 300 }),
  body('items.*.receivedQuantity').custom((v) => Number.isFinite(v) && v >= 0),
  body('items.*.acceptedQuantity').custom((v) => Number.isFinite(v) && v >= 0),
  body('items.*.rejectedQuantity').optional().custom((v) => Number.isFinite(v) && v >= 0),
  body('items.*.damagedQuantity').optional().custom((v) => Number.isFinite(v) && v >= 0),
  body('items.*.inspectionNotes').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  body('receiptDate').optional().isISO8601(),
  body('deliveryNoteNumber').optional({ nullable: true }).trim().isLength({ max: 80 }),
  body('warehouseLocation').optional().trim().isLength({ min: 1, max: 80 }),
  body('inspectionSummary').optional({ nullable: true }).trim().isLength({ max: 1500 }),
  handleValidationErrors,
];
