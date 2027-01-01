import mongoose from 'mongoose';
import {
  BUDGET_STATUS,
  BUDGET_STATUS_VALUES,
  DEFAULT_CURRENCY,
  SUPPORTED_CURRENCIES,
  REGEX_PATTERNS,
} from '../utils/constants.js';
import { isNonNegativeSafeInteger } from '../utils/calculateTotals.js';

const { Schema } = mongoose;

const budgetSchema = new Schema(
  {
    department: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      required: [true, 'Department is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Budget name is required'],
      trim: true,
      minlength: [2, 'Budget name must be at least 2 characters'],
      maxlength: [140, 'Budget name cannot exceed 140 characters'],
    },
    fiscalPeriod: {
      type: String,
      required: [true, 'Fiscal period is required'],
      trim: true,
      uppercase: true,
      match: [
        REGEX_PATTERNS.FISCAL_PERIOD,
        'Fiscal period must match formats like FY2026-27, 2026-Q1, 2026-04, or 2026',
      ],
    },
    allocatedAmountPaise: {
      type: Number,
      required: [true, 'Allocated amount (in paise) is required'],
      min: [0, 'Allocated amount cannot be negative'],
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Allocated amount must be a non-negative integer in minor units (paise)',
      },
    },
    /**
     * Funds reserved by approved purchase requests / open purchase orders not yet finalized as spent.
     */
    committedAmountPaise: {
      type: Number,
      default: 0,
      min: [0, 'Committed amount cannot be negative'],
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Committed amount must be a non-negative integer in minor units (paise)',
      },
    },
    /**
     * Funds finalized as expended via approved invoices / completed payments.
     */
    spentAmountPaise: {
      type: Number,
      default: 0,
      min: [0, 'Spent amount cannot be negative'],
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Spent amount must be a non-negative integer in minor units (paise)',
      },
    },
    currency: {
      type: String,
      enum: {
        values: SUPPORTED_CURRENCIES,
        message: 'Unsupported currency code',
      },
      default: DEFAULT_CURRENCY,
      uppercase: true,
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
    },
    endDate: {
      type: Date,
      required: [true, 'End date is required'],
    },
    status: {
      type: String,
      enum: {
        values: BUDGET_STATUS_VALUES,
        message: 'Invalid budget status',
      },
      default: BUDGET_STATUS.ACTIVE,
      index: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [1000, 'Notes cannot exceed 1000 characters'],
      default: '',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
    toJSON: {
      virtuals: true,
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      virtuals: true,
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Prevent duplicate budgets with the same department + fiscalPeriod + name
budgetSchema.index({ department: 1, fiscalPeriod: 1, name: 1 }, { unique: true });
budgetSchema.index({ department: 1, status: 1, startDate: 1, endDate: 1 });
budgetSchema.index({ fiscalPeriod: 1, status: 1 });

budgetSchema.virtual('remainingAmountPaise').get(function getRemainingAmountPaise() {
  const allocated = this.allocatedAmountPaise || 0;
  const committed = this.committedAmountPaise || 0;
  const spent = this.spentAmountPaise || 0;
  return Math.max(0, allocated - committed - spent);
});

budgetSchema.virtual('utilizedAmountPaise').get(function getUtilizedAmountPaise() {
  return (this.committedAmountPaise || 0) + (this.spentAmountPaise || 0);
});

budgetSchema.pre('validate', function validateBudgetConstraints() {
  if (this.fiscalPeriod) {
    this.fiscalPeriod = this.fiscalPeriod.trim().toUpperCase();
  }
  if (this.currency) {
    this.currency = this.currency.trim().toUpperCase();
  }
  if (this.startDate && this.endDate && this.endDate <= this.startDate) {
    this.invalidate('endDate', 'End date must be after start date.');
  }
  const utilized = (this.committedAmountPaise || 0) + (this.spentAmountPaise || 0);
  if (Number.isSafeInteger(this.allocatedAmountPaise) && utilized > this.allocatedAmountPaise) {
    this.invalidate(
      'allocatedAmountPaise',
      'Allocated amount cannot be less than the sum of committed and spent amounts.'
    );
  }
});

const Budget = mongoose.models.Budget || mongoose.model('Budget', budgetSchema);

export default Budget;
