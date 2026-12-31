import { body } from 'express-validator';
import { REGEX_PATTERNS } from '../utils/constants.js';
import {
  handleValidationErrors,
  rejectUnexpectedBodyFields,
} from '../middleware/validationMiddleware.js';

export const createDepartmentAllowedFields = ['name', 'code', 'description', 'manager', 'isActive'];
export const updateDepartmentAllowedFields = ['name', 'code', 'description', 'manager', 'isActive'];

export const createDepartmentValidator = [
  rejectUnexpectedBodyFields(createDepartmentAllowedFields),
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Department name is required.')
    .isLength({ min: 2, max: 100 })
    .withMessage('Department name must be between 2 and 100 characters.'),
  body('code')
    .trim()
    .notEmpty()
    .withMessage('Department code is required.')
    .toUpperCase()
    .matches(REGEX_PATTERNS.CODE)
    .withMessage('Department code must be 2-30 characters (A-Z, 0-9, -, _).'),
  body('description')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 500 })
    .withMessage('Description cannot exceed 500 characters.'),
  body('manager')
    .optional({ nullable: true })
    .isMongoId()
    .withMessage('Manager must be a valid user ObjectId.'),
  body('isActive')
    .optional()
    .isBoolean()
    .withMessage('isActive must be a boolean.'),
  handleValidationErrors,
];

export const updateDepartmentValidator = [
  rejectUnexpectedBodyFields(updateDepartmentAllowedFields),
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Department name must be between 2 and 100 characters.'),
  body('code')
    .optional()
    .trim()
    .toUpperCase()
    .matches(REGEX_PATTERNS.CODE)
    .withMessage('Department code must be 2-30 characters (A-Z, 0-9, -, _).'),
  body('description')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 500 })
    .withMessage('Description cannot exceed 500 characters.'),
  body('manager')
    .optional({ nullable: true })
    .isMongoId()
    .withMessage('Manager must be a valid user ObjectId.'),
  body('isActive')
    .optional()
    .isBoolean()
    .withMessage('isActive must be a boolean.'),
  handleValidationErrors,
];
