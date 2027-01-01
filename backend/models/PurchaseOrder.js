import mongoose from 'mongoose';
import {
  PURCHASE_ORDER_STATUS,
  PURCHASE_ORDER_STATUS_VALUES,
  DEFAULT_CURRENCY,
  SUPPORTED_CURRENCIES,
  PAYMENT_TERMS,
  UNITS_OF_MEASUREMENT,
} from '../utils/constants.js';
import { isNonNegativeSafeInteger } from '../utils/calculateTotals.js';

const { Schema } = mongoose;

const addressSnapshotSchema = new Schema(
  {
    recipientName: { type: String, trim: true, maxlength: 160, default: '' },
    line1: { type: String, required: true, trim: true, maxlength: 200 },
    line2: { type: String, trim: true, maxlength: 200, default: '' },
    city: { type: String, required: true, trim: true, maxlength: 100 },
    state: { type: String, required: true, trim: true, maxlength: 100 },
    postalCode: { type: String, required: true, trim: true, maxlength: 20 },
    country: { type: String, trim: true, maxlength: 80, default: 'India' },
    gstin: { type: String, trim: true, uppercase: true, default: '' },
  },
  { _id: false }
);

const purchaseOrderItemSchema = new Schema(
  {
    product: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      default: null,
    },
    // Immutable historical snapshot fields
    skuSnapshot: { type: String, trim: true, uppercase: true, default: '' },
    nameSnapshot: { type: String, required: true, trim: true, maxlength: 200 },
    descriptionSnapshot: { type: String, trim: true, maxlength: 500, default: '' },
    hsnSacCodeSnapshot: { type: String, trim: true, default: '' },
    unitOfMeasurement: {
      type: String,
      enum: UNITS_OF_MEASUREMENT,
      default: 'unit',
    },
    quantity: {
      type: Number,
      required: true,
      min: [0.001, 'Quantity must be greater than zero'],
    },
    deliveredQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    unitPricePaise: {
      type: Number,
      required: true,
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
    cgstPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'CGST must be an integer in paise' },
    },
    sgstPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'SGST must be an integer in paise' },
    },
    igstPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'IGST must be an integer in paise' },
    },
    taxAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'Tax amount must be an integer in paise' },
    },
    taxableAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'Taxable amount must be an integer in paise' },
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

const historyEntrySchema = new Schema(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, trim: true, required: true },
    fromStatus: { type: String, trim: true, default: null },
    toStatus: { type: String, trim: true, required: true },
    comments: { type: String, trim: true, maxlength: 1000, default: '' },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const purchaseOrderSchema = new Schema(
  {
    orderNumber: {
      type: String,
      required: [true, 'Purchase order number is required'],
      trim: true,
      uppercase: true,
      unique: true,
      maxlength: 40,
    },
    purchaseRequest: {
      type: Schema.Types.ObjectId,
      ref: 'PurchaseRequest',
      default: null,
      index: true,
    },
    selectedQuotation: {
      type: Schema.Types.ObjectId,
      ref: 'Quotation',
      default: null,
      index: true,
    },
    supplier: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      required: [true, 'Supplier reference is required'],
      index: true,
    },
    supplierSnapshot: {
      companyName: { type: String, trim: true, default: '' },
      supplierCode: { type: String, trim: true, uppercase: true, default: '' },
      gstin: { type: String, trim: true, uppercase: true, default: '' },
      email: { type: String, trim: true, lowercase: true, default: '' },
    },
    department: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      required: [true, 'Department reference is required'],
      index: true,
    },
    items: {
      type: [purchaseOrderItemSchema],
      validate: {
        validator(arr) {
          return Array.isArray(arr) && arr.length > 0;
        },
        message: 'Purchase order must include at least one item',
      },
    },
    subtotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'Subtotal must be an integer in paise' },
    },
    discountTotalPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'Discount total must be an integer in paise' },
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
    currency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      default: DEFAULT_CURRENCY,
      uppercase: true,
    },
    deliveryAddressSnapshot: {
      type: addressSnapshotSchema,
      required: [true, 'Delivery address snapshot is required'],
    },
    billingAddressSnapshot: {
      type: addressSnapshotSchema,
      required: [true, 'Billing address snapshot is required'],
    },
    expectedDeliveryDate: {
      type: Date,
      required: [true, 'Expected delivery date is required'],
    },
    paymentTerms: {
      type: String,
      enum: PAYMENT_TERMS,
      default: 'net_30',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    status: {
      type: String,
      enum: {
        values: PURCHASE_ORDER_STATUS_VALUES,
        message: 'Invalid purchase order status',
      },
      default: PURCHASE_ORDER_STATUS.DRAFT,
      index: true,
    },
    approvalHistory: {
      type: [historyEntrySchema],
      default: [],
    },
    statusHistory: {
      type: [historyEntrySchema],
      default: [],
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    confirmedAt: {
      type: Date,
      default: null,
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    budget: {
      type: Schema.Types.ObjectId,
      ref: 'Budget',
      default: null,
      index: true,
    },
    budgetReservedAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: isNonNegativeSafeInteger, message: 'Budget reserved amount must be an integer in paise' },
    },
    shipmentDetails: {
      carrier: { type: String, trim: true, maxlength: 120, default: '' },
      trackingNumber: { type: String, trim: true, maxlength: 120, default: '' },
      shippedAt: { type: Date, default: null },
      estimatedArrivalDate: { type: Date, default: null },
      notes: { type: String, trim: true, maxlength: 1000, default: '' },
    },
    exceptionApprovedReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    pdfDocumentPath: {
      type: String,
      trim: true,
      maxlength: 500,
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

purchaseOrderSchema.index({ supplier: 1, status: 1, createdAt: -1 });
purchaseOrderSchema.index({ department: 1, status: 1, createdAt: -1 });
purchaseOrderSchema.index({ status: 1, expectedDeliveryDate: 1 });

purchaseOrderSchema.pre('validate', function validatePurchaseOrderTotals() {
  if (this.orderNumber) {
    this.orderNumber = this.orderNumber.trim().toUpperCase();
  }
  if (
    isNonNegativeSafeInteger(this.subtotalPaise) &&
    isNonNegativeSafeInteger(this.taxTotalPaise) &&
    isNonNegativeSafeInteger(this.shippingChargesPaise) &&
    isNonNegativeSafeInteger(this.grandTotalPaise)
  ) {
    const expectedGrand = this.subtotalPaise + this.taxTotalPaise + this.shippingChargesPaise;
    if (this.grandTotalPaise !== expectedGrand) {
      this.invalidate(
        'grandTotalPaise',
        'Grand total must equal subtotal + tax total + shipping charges.'
      );
    }
  }
});

const PurchaseOrder =
  mongoose.models.PurchaseOrder || mongoose.model('PurchaseOrder', purchaseOrderSchema);

export default PurchaseOrder;
