import mongoose from 'mongoose';
import {
  SUPPLIER_STATUS,
  SUPPLIER_STATUS_VALUES,
  PAYMENT_TERMS,
  REGEX_PATTERNS,
} from '../utils/constants.js';

const { Schema } = mongoose;

const addressSchema = new Schema(
  {
    line1: { type: String, trim: true, maxlength: 200, default: '' },
    line2: { type: String, trim: true, maxlength: 200, default: '' },
    city: { type: String, trim: true, maxlength: 100, default: '' },
    state: { type: String, trim: true, maxlength: 100, default: '' },
    postalCode: { type: String, trim: true, maxlength: 20, default: '' },
  },
  { _id: false }
);

function isIndiaCountry(country) {
  if (!country) return true;
  const normalized = String(country).trim().toLowerCase();
  return normalized === 'india' || normalized === 'in';
}

const supplierSchema = new Schema(
  {
    supplierCode: {
      type: String,
      required: [true, 'Supplier code is required'],
      trim: true,
      uppercase: true,
      unique: true,
      match: [
        REGEX_PATTERNS.CODE,
        'Supplier code must be 2-30 characters using uppercase letters, numbers, hyphens, or underscores',
      ],
    },
    companyName: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
      minlength: [2, 'Company name must be at least 2 characters'],
      maxlength: [160, 'Company name cannot exceed 160 characters'],
    },
    companyNameNormalized: {
      type: String,
      trim: true,
      lowercase: true,
      index: true,
    },
    contactPerson: {
      type: String,
      required: [true, 'Contact person is required'],
      trim: true,
      maxlength: [120, 'Contact person name cannot exceed 120 characters'],
    },
    email: {
      type: String,
      required: [true, 'Supplier email is required'],
      trim: true,
      lowercase: true,
      unique: true,
      maxlength: [254, 'Email cannot exceed 254 characters'],
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Please provide a valid email address'],
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      maxlength: [20, 'Phone number cannot exceed 20 characters'],
      match: [REGEX_PATTERNS.PHONE, 'Please provide a valid phone number'],
    },
    website: {
      type: String,
      trim: true,
      maxlength: [300, 'Website URL cannot exceed 300 characters'],
      default: '',
      validate: {
        validator(val) {
          if (!val) return true;
          return /^https?:\/\/.+/i.test(val);
        },
        message: 'Website must start with http:// or https://',
      },
    },
    address: {
      type: addressSchema,
      default: () => ({}),
    },
    country: {
      type: String,
      trim: true,
      maxlength: [80, 'Country cannot exceed 80 characters'],
      default: 'India',
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      sparse: true,
      unique: true,
      validate: {
        validator(val) {
          if (!val) return true;
          return REGEX_PATTERNS.GSTIN.test(val);
        },
        message: 'Invalid Indian GSTIN format',
      },
    },
    pan: {
      type: String,
      trim: true,
      uppercase: true,
      sparse: true,
      unique: true,
      validate: {
        validator(val) {
          if (!val) return true;
          return REGEX_PATTERNS.PAN.test(val);
        },
        message: 'Invalid Indian PAN format',
      },
    },
    categories: {
      type: [
        {
          type: String,
          trim: true,
          lowercase: true,
          maxlength: 80,
        },
      ],
      default: [],
      validate: {
        validator(arr) {
          return Array.isArray(arr) && arr.length <= 25;
        },
        message: 'A supplier can have at most 25 categories',
      },
    },
    paymentTerms: {
      type: String,
      enum: {
        values: PAYMENT_TERMS,
        message: 'Invalid payment terms',
      },
      default: 'net_30',
    },
    estimatedLeadTimeDays: {
      type: Number,
      default: 7,
      min: [0, 'Lead time cannot be negative'],
      max: [365, 'Lead time cannot exceed 365 days'],
      validate: {
        validator: Number.isInteger,
        message: 'Lead time must be a whole number of days',
      },
    },
    rating: {
      type: Number,
      default: 0,
      min: [0, 'Rating cannot be less than 0'],
      max: [5, 'Rating cannot exceed 5'],
    },
    status: {
      type: String,
      enum: {
        values: SUPPLIER_STATUS_VALUES,
        message: 'Invalid supplier status',
      },
      default: SUPPLIER_STATUS.ACTIVE,
      index: true,
    },
    totalOrders: {
      type: Number,
      default: 0,
      min: [0, 'Total orders cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Total orders must be an integer',
      },
    },
    completedOrders: {
      type: Number,
      default: 0,
      min: [0, 'Completed orders cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Completed orders must be an integer',
      },
    },
    delayedOrders: {
      type: Number,
      default: 0,
      min: [0, 'Delayed orders cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Delayed orders must be an integer',
      },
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

supplierSchema.index({ categories: 1, status: 1 });
supplierSchema.index({ rating: -1, status: 1 });
supplierSchema.index({ estimatedLeadTimeDays: 1 });
supplierSchema.index({ companyName: 'text', categories: 'text' });

supplierSchema.pre('validate', function normalizeAndValidateSupplier() {
  if (this.supplierCode) {
    this.supplierCode = this.supplierCode.trim().toUpperCase();
  }
  if (this.companyName) {
    this.companyName = this.companyName.trim();
    this.companyNameNormalized = this.companyName.toLowerCase();
  }
  if (this.email) {
    this.email = this.email.trim().toLowerCase();
  }
  if (Array.isArray(this.categories)) {
    this.categories = [...new Set(this.categories.map((c) => String(c).trim().toLowerCase()).filter(Boolean))];
  }
  if (this.gstin) {
    this.gstin = this.gstin.trim().toUpperCase();
  }
  if (this.pan) {
    this.pan = this.pan.trim().toUpperCase();
  }

  // Conditional tax identifier consistency for Indian suppliers
  if (!isIndiaCountry(this.country)) {
    // International suppliers are not required to supply GSTIN/PAN
    return;
  }
  if (this.gstin && this.pan && this.gstin.slice(2, 12) !== this.pan) {
    this.invalidate('gstin', 'GSTIN characters 3-12 must match the supplier PAN.');
  }
  if (this.completedOrders > this.totalOrders) {
    this.invalidate('completedOrders', 'Completed orders cannot exceed total orders.');
  }
  if (this.delayedOrders > this.totalOrders) {
    this.invalidate('delayedOrders', 'Delayed orders cannot exceed total orders.');
  }
});

const Supplier = mongoose.models.Supplier || mongoose.model('Supplier', supplierSchema);

export default Supplier;
