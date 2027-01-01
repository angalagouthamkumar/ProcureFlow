import mongoose from 'mongoose';
import {
  PURCHASE_REQUEST_STATUS,
  PURCHASE_REQUEST_STATUS_VALUES,
  PURCHASE_REQUEST_PRIORITY,
  PURCHASE_REQUEST_PRIORITY_VALUES,
  DEFAULT_CURRENCY,
  SUPPORTED_CURRENCIES,
  UNITS_OF_MEASUREMENT,
} from '../utils/constants.js';
import { isNonNegativeSafeInteger } from '../utils/calculateTotals.js';

const { Schema } = mongoose;

const requestItemSchema = new Schema(
  {
    product: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      default: null,
    },
    description: {
      type: String,
      required: [true, 'Item description is required'],
      trim: true,
      maxlength: [300, 'Item description cannot exceed 300 characters'],
    },
    unitOfMeasurement: {
      type: String,
      enum: UNITS_OF_MEASUREMENT,
      default: 'unit',
    },
    quantity: {
      type: Number,
      required: [true, 'Item quantity is required'],
      min: [0.001, 'Quantity must be greater than zero'],
    },
    estimatedUnitPricePaise: {
      type: Number,
      required: [true, 'Estimated unit price (in paise) is required'],
      min: [0, 'Estimated unit price cannot be negative'],
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Estimated unit price must be a non-negative integer in paise',
      },
    },
    estimatedLineTotalPaise: {
      type: Number,
      required: [true, 'Estimated line total (in paise) is required'],
      min: [0, 'Estimated line total cannot be negative'],
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Estimated line total must be a non-negative integer in paise',
      },
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
  },
  { _id: false }
);

const approvalHistoryEntrySchema = new Schema(
  {
    actor: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      trim: true,
      required: true,
    },
    action: {
      type: String,
      enum: ['submitted', 'approved', 'rejected', 'returned', 'cancelled', 'ordered'],
      required: true,
    },
    comments: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    actedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const purchaseRequestSchema = new Schema(
  {
    requestNumber: {
      type: String,
      required: [true, 'Purchase request number is required'],
      trim: true,
      uppercase: true,
      unique: true,
      maxlength: 40,
    },
    requestedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Requester reference is required'],
      index: true,
    },
    department: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      required: [true, 'Department reference is required'],
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Request title is required'],
      trim: true,
      minlength: [3, 'Title must be at least 3 characters'],
      maxlength: [160, 'Title cannot exceed 160 characters'],
    },
    businessJustification: {
      type: String,
      required: [true, 'Business justification is required'],
      trim: true,
      maxlength: [2000, 'Business justification cannot exceed 2000 characters'],
    },
    items: {
      type: [requestItemSchema],
      validate: {
        validator(arr) {
          return Array.isArray(arr) && arr.length > 0;
        },
        message: 'At least one requested item is required',
      },
    },
    currency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      default: DEFAULT_CURRENCY,
      uppercase: true,
    },
    estimatedTotalPaise: {
      type: Number,
      required: [true, 'Estimated total (in paise) is required'],
      min: [0, 'Estimated total cannot be negative'],
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Estimated total must be a non-negative integer in paise',
      },
    },
    priority: {
      type: String,
      enum: {
        values: PURCHASE_REQUEST_PRIORITY_VALUES,
        message: 'Invalid priority level',
      },
      default: PURCHASE_REQUEST_PRIORITY.MEDIUM,
      index: true,
    },
    requiredDeliveryDate: {
      type: Date,
      required: [true, 'Required delivery date is required'],
    },
    status: {
      type: String,
      enum: {
        values: PURCHASE_REQUEST_STATUS_VALUES,
        message: 'Invalid purchase request status',
      },
      default: PURCHASE_REQUEST_STATUS.DRAFT,
      index: true,
    },
    assignedApprover: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    approvalHistory: {
      type: [approvalHistoryEntrySchema],
      default: [],
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    rejectedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    orderedAt: {
      type: Date,
      default: null,
    },
    budget: {
      type: Schema.Types.ObjectId,
      ref: 'Budget',
      default: null,
      index: true,
    },
    reservedAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Reserved amount must be a non-negative integer in paise',
      },
    },
    duplicateWarningAcknowledged: {
      type: Boolean,
      default: false,
    },
    duplicateMatches: {
      type: [
        {
          purchaseRequest: { type: Schema.Types.ObjectId, ref: 'PurchaseRequest' },
          requestNumber: { type: String, trim: true },
          similarityType: { type: String, enum: ['exact', 'similar'] },
          score: { type: Number, min: 0, max: 100 },
        },
      ],
      default: [],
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

purchaseRequestSchema.index({ department: 1, status: 1, createdAt: -1 });
purchaseRequestSchema.index({ requestedBy: 1, status: 1, createdAt: -1 });
purchaseRequestSchema.index({ status: 1, priority: 1, requiredDeliveryDate: 1 });

purchaseRequestSchema.pre('validate', function validatePurchaseRequest() {
  if (this.requestNumber) {
    this.requestNumber = this.requestNumber.trim().toUpperCase();
  }
  if (this.status === PURCHASE_REQUEST_STATUS.REJECTED && !this.rejectionReason) {
    this.invalidate('rejectionReason', 'Rejection reason is required when rejecting a request.');
  }
});

const PurchaseRequest =
  mongoose.models.PurchaseRequest || mongoose.model('PurchaseRequest', purchaseRequestSchema);

export default PurchaseRequest;
