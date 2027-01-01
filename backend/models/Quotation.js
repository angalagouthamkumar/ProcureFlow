import mongoose from 'mongoose';
import {
  QUOTATION_STATUS,
  QUOTATION_STATUS_VALUES,
  DEFAULT_CURRENCY,
  SUPPORTED_CURRENCIES,
  PAYMENT_TERMS,
  UNITS_OF_MEASUREMENT,
} from '../utils/constants.js';
import { isNonNegativeSafeInteger } from '../utils/calculateTotals.js';

const { Schema } = mongoose;

const quotationItemSchema = new Schema(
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
      maxlength: 300,
    },
    unitOfMeasurement: {
      type: String,
      enum: UNITS_OF_MEASUREMENT,
      default: 'unit',
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [0.001, 'Quantity must be greater than zero'],
    },
    unitPricePaise: {
      type: Number,
      required: [true, 'Unit price (in paise) is required'],
      min: 0,
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Unit price must be a non-negative integer in paise',
      },
    },
    discountPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Discount must be a non-negative integer in paise',
      },
    },
    gstRate: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    taxAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Tax amount must be a non-negative integer in paise',
      },
    },
    lineTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Line total must be a non-negative integer in paise',
      },
    },
  },
  { _id: false }
);

const quotationSchema = new Schema(
  {
    quotationNumber: {
      type: String,
      required: [true, 'Quotation number is required'],
      trim: true,
      uppercase: true,
      unique: true,
      maxlength: 40,
    },
    supplier: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      required: [true, 'Supplier reference is required'],
      index: true,
    },
    purchaseRequest: {
      type: Schema.Types.ObjectId,
      ref: 'PurchaseRequest',
      required: [true, 'Purchase request reference is required'],
      index: true,
    },
    items: {
      type: [quotationItemSchema],
      validate: {
        validator(arr) {
          return Array.isArray(arr) && arr.length > 0;
        },
        message: 'At least one quotation item is required',
      },
    },
    subtotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Subtotal must be a non-negative integer in paise',
      },
    },
    discountTotalPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Discount total must be a non-negative integer in paise',
      },
    },
    taxTotalPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Tax total must be a non-negative integer in paise',
      },
    },
    shippingChargesPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Shipping charges must be a non-negative integer in paise',
      },
    },
    totalAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Total amount must be a non-negative integer in paise',
      },
    },
    currency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      default: DEFAULT_CURRENCY,
      uppercase: true,
    },
    deliveryTerms: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    estimatedDeliveryDays: {
      type: Number,
      required: [true, 'Estimated delivery duration is required'],
      min: [0, 'Estimated delivery days cannot be negative'],
      max: [365, 'Estimated delivery days cannot exceed 365'],
      validate: {
        validator: Number.isInteger,
        message: 'Estimated delivery days must be an integer',
      },
    },
    paymentTerms: {
      type: String,
      enum: PAYMENT_TERMS,
      default: 'net_30',
    },
    validUntil: {
      type: Date,
      required: [true, 'Quotation validity date is required'],
    },
    documentPath: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    status: {
      type: String,
      enum: {
        values: QUOTATION_STATUS_VALUES,
        message: 'Invalid quotation status',
      },
      default: QUOTATION_STATUS.SUBMITTED,
      index: true,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    submittedAt: { type: Date, default: null },
    selectedAt: { type: Date, default: null },
    rejectedAt: { type: Date, default: null },
    createdBy: {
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

quotationSchema.index({ purchaseRequest: 1, supplier: 1, currency: 1 });
quotationSchema.index({ purchaseRequest: 1, totalAmountPaise: 1 });
quotationSchema.index({ supplier: 1, status: 1, createdAt: -1 });
quotationSchema.index({ validUntil: 1, status: 1 });

quotationSchema.pre('validate', function normalizeQuotation() {
  if (this.quotationNumber) {
    this.quotationNumber = this.quotationNumber.trim().toUpperCase();
  }
  if (this.currency) {
    this.currency = this.currency.trim().toUpperCase();
  }
  if (
    isNonNegativeSafeInteger(this.subtotalPaise) &&
    isNonNegativeSafeInteger(this.taxTotalPaise) &&
    isNonNegativeSafeInteger(this.totalAmountPaise) &&
    this.totalAmountPaise < this.subtotalPaise
  ) {
    this.invalidate('totalAmountPaise', 'Total amount cannot be less than subtotal.');
  }
});

const Quotation = mongoose.models.Quotation || mongoose.model('Quotation', quotationSchema);

export default Quotation;
