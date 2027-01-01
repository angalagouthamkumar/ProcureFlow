import mongoose from 'mongoose';
import {
  INVOICE_STATUS,
  INVOICE_STATUS_VALUES,
  THREE_WAY_MATCH_STATUS,
  THREE_WAY_MATCH_STATUS_VALUES,
  DEFAULT_CURRENCY,
  SUPPORTED_CURRENCIES,
} from '../utils/constants.js';
import { isNonNegativeSafeInteger } from '../utils/calculateTotals.js';

const { Schema } = mongoose;

const invoiceItemSchema = new Schema(
  {
    product: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      default: null,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    quantity: {
      type: Number,
      required: true,
      min: [0.001, 'Quantity must be greater than zero'],
    },
    unitPricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'Unit price must be an integer in paise' },
    },
    discountPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'Discount must be an integer in paise' },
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
      validate: { validator: isNonNegativeSafeInteger, message: 'Tax amount must be an integer in paise' },
    },
    lineTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'Line total must be an integer in paise' },
    },
  },
  { _id: false }
);

const discrepancySchema = new Schema(
  {
    field: { type: String, trim: true, required: true },
    expected: { type: Schema.Types.Mixed, default: null },
    actual: { type: Schema.Types.Mixed, default: null },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { _id: false }
);

const invoiceSchema = new Schema(
  {
    supplierInvoiceNumber: {
      type: String,
      required: [true, 'Supplier invoice number is required'],
      trim: true,
      uppercase: true,
      maxlength: 60,
    },
    internalInvoiceNumber: {
      type: String,
      required: [true, 'Internal invoice identifier is required'],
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
    purchaseOrder: {
      type: Schema.Types.ObjectId,
      ref: 'PurchaseOrder',
      required: [true, 'Purchase order reference is required'],
      index: true,
    },
    goodsReceipts: [
      {
        type: Schema.Types.ObjectId,
        ref: 'GoodsReceipt',
      },
    ],
    items: {
      type: [invoiceItemSchema],
      validate: {
        validator(arr) {
          return Array.isArray(arr) && arr.length > 0;
        },
        message: 'Invoice must include at least one line item',
      },
    },
    invoiceDate: {
      type: Date,
      required: [true, 'Invoice date is required'],
    },
    dueDate: {
      type: Date,
      required: [true, 'Payment due date is required'],
    },
    subtotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'Subtotal must be an integer in paise' },
    },
    taxTotalPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'Tax total must be an integer in paise' },
    },
    shippingChargesPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'Shipping charges must be an integer in paise' },
    },
    grandTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'Grand total must be an integer in paise' },
    },
    amountPaidPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'Amount paid must be an integer in paise' },
    },
    outstandingAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'Outstanding amount must be an integer in paise' },
    },
    currency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      default: DEFAULT_CURRENCY,
      uppercase: true,
    },
    documentPath: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    status: {
      type: String,
      enum: {
        values: INVOICE_STATUS_VALUES,
        message: 'Invalid invoice status',
      },
      default: INVOICE_STATUS.SUBMITTED,
      index: true,
    },
    threeWayMatchStatus: {
      type: String,
      enum: {
        values: THREE_WAY_MATCH_STATUS_VALUES,
        message: 'Invalid three-way matching status',
      },
      default: THREE_WAY_MATCH_STATUS.PENDING,
      index: true,
    },
    discrepancies: {
      type: [discrepancySchema],
      default: [],
    },
    matchOverrideReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    matchOverrideBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    submittedAt: { type: Date, default: null },
    matchedAt: { type: Date, default: null },
    approvedAt: { type: Date, default: null },
    rejectedAt: { type: Date, default: null },
    statusHistory: {
      type: [
        {
          actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
          role: { type: String, trim: true, required: true },
          fromStatus: { type: String, trim: true, default: null },
          toStatus: { type: String, trim: true, required: true },
          comments: { type: String, trim: true, maxlength: 1000, default: '' },
          changedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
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

// Prevent duplicate invoice numbers for the same supplier
invoiceSchema.index({ supplier: 1, supplierInvoiceNumber: 1 }, { unique: true });
invoiceSchema.index({ status: 1, dueDate: 1 });
invoiceSchema.index({ purchaseOrder: 1, status: 1 });

invoiceSchema.pre('validate', function validateInvoiceConstraints() {
  if (this.supplierInvoiceNumber) {
    this.supplierInvoiceNumber = this.supplierInvoiceNumber.trim().toUpperCase();
  }
  if (this.internalInvoiceNumber) {
    this.internalInvoiceNumber = this.internalInvoiceNumber.trim().toUpperCase();
  }
  if (this.invoiceDate && this.dueDate && this.dueDate < this.invoiceDate) {
    this.invalidate('dueDate', 'Payment due date cannot be before invoice date.');
  }
  if (isNonNegativeSafeInteger(this.grandTotalPaise) && isNonNegativeSafeInteger(this.amountPaidPaise)) {
    if (this.amountPaidPaise > this.grandTotalPaise) {
      this.invalidate('amountPaidPaise', 'Amount paid cannot exceed invoice grand total.');
    } else {
      this.outstandingAmountPaise = this.grandTotalPaise - this.amountPaidPaise;
    }
  }
});

const Invoice = mongoose.models.Invoice || mongoose.model('Invoice', invoiceSchema);

export default Invoice;
