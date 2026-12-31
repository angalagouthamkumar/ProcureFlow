import { body } from 'express-validator';
import {
  ROLE_VALUES,
  USER_STATUS_VALUES,
  REGEX_PATTERNS,
} from '../utils/constants.js';
import {
  handleValidationErrors,
  rejectUnexpectedBodyFields,
} from '../middleware/validationMiddleware.js';
import { STRONG_PASSWORD_REGEX, STRONG_PASSWORD_MESSAGE } from './authValidator.js';

export const createUserAllowedFields = [
  'name',
  'email',
  'password',
  'role',
  'department',
  'supplier',
  'employeeId',
  'phone',
  'status',
];

export const updateUserAllowedFields = [
  'name',
  'department',
  'supplier',
  'employeeId',
  'phone',
  'profileImage',
];

export const updateUserStatusAllowedFields = ['status'];
export const updateUserRoleAllowedFields = ['role', 'department', 'supplier'];

export const createUserValidator = [
  rejectUnexpectedBodyFields(createUserAllowedFields),
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Name is required.')
    .isLength({ min: 2, max: 120 })
    .withMessage('Name must be between 2 and 120 characters.'),
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required.')
    .isEmail()
    .withMessage('Please provide a valid email address.')
    .isLength({ max: 254 })
    .normalizeEmail({ gmail_remove_dots: false }),
  body('password')
    .isString()
    .matches(STRONG_PASSWORD_REGEX)
    .withMessage(STRONG_PASSWORD_MESSAGE),
  body('role')
    .optional()
    .isIn(ROLE_VALUES)
    .withMessage(`Role must be one of: ${ROLE_VALUES.join(', ')}.`),
  body('status')
    .optional()
    .isIn(USER_STATUS_VALUES)
    .withMessage(`Status must be one of: ${USER_STATUS_VALUES.join(', ')}.`),
  body('department')
    .optional({ nullable: true })
    .isMongoId()
    .withMessage('Department must be a valid ObjectId.'),
  body('supplier')
    .optional({ nullable: true })
    .isMongoId()
    .withMessage('Supplier must be a valid ObjectId.'),
  body('employeeId')
    .optional({ nullable: true, values: 'falsy' })
    .trim()
    .isLength({ max: 40 })
    .withMessage('Employee ID cannot exceed 40 characters.'),
  body('phone')
    .optional({ nullable: true, values: 'falsy' })
    .trim()
    .matches(REGEX_PATTERNS.PHONE)
    .withMessage('Please provide a valid phone number.'),
  handleValidationErrors,
];

export const updateUserValidator = [
  rejectUnexpectedBodyFields(updateUserAllowedFields),
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 120 })
    .withMessage('Name must be between 2 and 120 characters.'),
  body('department')
    .optional({ nullable: true })
    .isMongoId()
    .withMessage('Department must be a valid ObjectId.'),
  body('supplier')
    .optional({ nullable: true })
    .isMongoId()
    .withMessage('Supplier must be a valid ObjectId.'),
  body('employeeId')
    .optional({ nullable: true, values: 'falsy' })
    .trim()
    .isLength({ max: 40 })
    .withMessage('Employee ID cannot exceed 40 characters.'),
  body('phone')
    .optional({ nullable: true, values: 'falsy' })
    .trim()
    .matches(REGEX_PATTERNS.PHONE)
    .withMessage('Please provide a valid phone number.'),
  body('profileImage')
    .optional({ nullable: true, values: 'falsy' })
    .trim()
    .isLength({ max: 500 })
    .withMessage('Profile image path cannot exceed 500 characters.'),
  handleValidationErrors,
];

export const updateUserStatusValidator = [
  rejectUnexpectedBodyFields(updateUserStatusAllowedFields),
  body('status')
    .notEmpty()
    .withMessage('Status is required.')
    .isIn(USER_STATUS_VALUES)
    .withMessage(`Status must be one of: ${USER_STATUS_VALUES.join(', ')}.`),
  handleValidationErrors,
];

export const updateUserRoleValidator = [
  rejectUnexpectedBodyFields(updateUserRoleAllowedFields),
  body('role')
    .notEmpty()
    .withMessage('Role is required.')
    .isIn(ROLE_VALUES)
    .withMessage(`Role must be one of: ${ROLE_VALUES.join(', ')}.`),
  body('department')
    .optional({ nullable: true })
    .isMongoId()
    .withMessage('Department must be a valid ObjectId.'),
  body('supplier')
    .optional({ nullable: true })
    .isMongoId()
    .withMessage('Supplier must be a valid ObjectId.'),
  handleValidationErrors,
];
