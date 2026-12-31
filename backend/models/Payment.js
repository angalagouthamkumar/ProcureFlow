import mongoose from 'mongoose';
import {
  PAYMENT_STATUS,
  PAYMENT_STATUS_VALUES,
  PAYMENT_METHOD_VALUES,
  DEFAULT_CURRENCY,
  SUPPORTED_CURRENCIES,
} from '../utils/constants.js';
import { isPositiveSafeInteger } from '../utils/calculateTotals.js';

const { Schema } = mongoose;

const paymentSchema = new Schema(
  {
    paymentReference: {
      type: String,
      required: [true, 'Payment reference is required'],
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
    invoice: {
      type: Schema.Types.ObjectId,
      ref: 'Invoice',
      required: [true, 'Invoice reference is required'],
      index: true,
    },
    purchaseOrder: {
      type: Schema.Types.ObjectId,
      ref: 'PurchaseOrder',
      required: [true, 'Purchase order reference is required'],
      index: true,
    },
    amountPaise: {
      type: Number,
      required: [true, 'Payment amount (in paise) is required'],
      min: [1, 'Payment amount must be greater than zero'],
      validate: {
        validator: isPositiveSafeInteger,
        message: 'Payment amount must be a positive integer in minor units (paise)',
      },
    },
    currency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      default: DEFAULT_CURRENCY,
      uppercase: true,
    },
    paymentMethod: {
      type: String,
      required: [true, 'Payment method is required'],
      enum: {
        values: PAYMENT_METHOD_VALUES,
        message: 'Invalid payment method',
      },
    },
    transactionReference: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
      index: true,
    },
    paymentDate: {
      type: Date,
      required: [true, 'Payment date is required'],
      default: Date.now,
    },
    status: {
      type: String,
      enum: {
        values: PAYMENT_STATUS_VALUES,
        message: 'Invalid payment status',
      },
      default: PAYMENT_STATUS.COMPLETED,
      index: true,
    },
    recordedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Recorded-by user reference is required'],
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    isExternalRecord: {
      type: Boolean,
      default: true,
      immutable: true,
    },
    reversedAt: {
      type: Date,
      default: null,
    },
    reversedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reversalReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
  },
  {
    timestamps: true,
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

paymentSchema.index({ supplier: 1, paymentDate: -1 });
paymentSchema.index({ invoice: 1, status: 1 });
paymentSchema.index({ status: 1, paymentDate: -1 });

paymentSchema.pre('validate', function normalizePayment() {
  if (this.paymentReference) {
    this.paymentReference = this.paymentReference.trim().toUpperCase();
  }
  if (this.currency) {
    this.currency = this.currency.trim().toUpperCase();
  }
});

const Payment = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);

export default Payment;
