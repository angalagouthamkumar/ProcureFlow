import { body } from 'express-validator';
import { REGEX_PATTERNS } from '../utils/constants.js';
import {
  handleValidationErrors,
  rejectUnexpectedBodyFields,
} from '../middleware/validationMiddleware.js';

export const STRONG_PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s]).{8,128}$/;

export const STRONG_PASSWORD_MESSAGE =
  'Password must be 8-128 characters long and include uppercase, lowercase, a number, and a special character.';

export const registerAllowedFields = ['name', 'email', 'password', 'phone', 'employeeId'];
export const loginAllowedFields = ['email', 'password'];
export const changePasswordAllowedFields = ['currentPassword', 'newPassword', 'confirmPassword'];

export const registerValidator = [
  rejectUnexpectedBodyFields(registerAllowedFields),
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
    .withMessage('Email cannot exceed 254 characters.')
    .normalizeEmail({ gmail_remove_dots: false }),
  body('password')
    .isString()
    .withMessage('Password must be a string.')
    .matches(STRONG_PASSWORD_REGEX)
    .withMessage(STRONG_PASSWORD_MESSAGE),
  body('phone')
    .optional({ values: 'falsy' })
    .trim()
    .matches(REGEX_PATTERNS.PHONE)
    .withMessage('Please provide a valid phone number.'),
  body('employeeId')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 40 })
    .withMessage('Employee ID cannot exceed 40 characters.'),
  handleValidationErrors,
];

export const loginValidator = [
  rejectUnexpectedBodyFields(loginAllowedFields),
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required.')
    .isEmail()
    .withMessage('Please provide a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false }),
  body('password')
    .isString()
    .withMessage('Password is required.')
    .notEmpty()
    .withMessage('Password is required.')
    .isLength({ max: 128 })
    .withMessage('Password cannot exceed 128 characters.'),
  handleValidationErrors,
];

export const changePasswordValidator = [
  rejectUnexpectedBodyFields(changePasswordAllowedFields),
  body('currentPassword')
    .isString()
    .withMessage('Current password is required.')
    .notEmpty()
    .withMessage('Current password is required.'),
  body('newPassword')
    .isString()
    .withMessage('New password is required.')
    .matches(STRONG_PASSWORD_REGEX)
    .withMessage(STRONG_PASSWORD_MESSAGE)
    .custom((value, { req }) => {
      if (value === req.body.currentPassword) {
        throw new Error('New password must be different from your current password.');
      }
      return true;
    }),
  body('confirmPassword')
    .optional()
    .custom((value, { req }) => {
      if (value !== req.body.newPassword) {
        throw new Error('Password confirmation does not match the new password.');
      }
      return true;
    }),
  handleValidationErrors,
];
