import mongoose from 'mongoose';
import {
  DEFAULT_CURRENCY,
  SUPPORTED_CURRENCIES,
  UNITS_OF_MEASUREMENT,
  REGEX_PATTERNS,
} from '../utils/constants.js';
import { isNonNegativeSafeInteger } from '../utils/calculateTotals.js';

const { Schema } = mongoose;

const productSchema = new Schema(
  {
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      minlength: [2, 'Product name must be at least 2 characters'],
      maxlength: [160, 'Product name cannot exceed 160 characters'],
    },
    nameNormalized: {
      type: String,
      trim: true,
      lowercase: true,
      index: true,
    },
    sku: {
      type: String,
      required: [true, 'Product SKU is required'],
      trim: true,
      uppercase: true,
      unique: true,
      match: [
        REGEX_PATTERNS.CODE,
        'SKU must be 2-30 characters using uppercase letters, numbers, hyphens, or underscores',
      ],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1500, 'Description cannot exceed 1500 characters'],
      default: '',
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      trim: true,
      lowercase: true,
      maxlength: [80, 'Category cannot exceed 80 characters'],
      index: true,
    },
    unitOfMeasurement: {
      type: String,
      required: [true, 'Unit of measurement is required'],
      enum: {
        values: UNITS_OF_MEASUREMENT,
        message: 'Invalid unit of measurement',
      },
      default: 'unit',
    },
    referenceUnitPricePaise: {
      type: Number,
      required: [true, 'Reference unit price (in paise) is required'],
      min: [0, 'Reference unit price cannot be negative'],
      validate: {
        validator: isNonNegativeSafeInteger,
        message: 'Reference unit price must be a non-negative integer in minor units (paise)',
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
    gstRate: {
      type: Number,
      default: 18,
      min: [0, 'GST rate cannot be negative'],
      max: [100, 'GST rate cannot exceed 100%'],
      validate: {
        validator(val) {
          if (!Number.isFinite(val)) return false;
          return Math.abs(val * 100 - Math.round(val * 100)) < 1e-6;
        },
        message: 'GST rate supports at most 2 decimal places',
      },
    },
    hsnSacCode: {
      type: String,
      trim: true,
      default: '',
      validate: {
        validator(val) {
          if (!val) return true;
          return REGEX_PATTERNS.HSN_SAC.test(val);
        },
        message: 'HSN/SAC code must be 4, 6, or 8 digits',
      },
    },
    preferredSuppliers: [
      {
        type: Schema.Types.ObjectId,
        ref: 'Supplier',
      },
    ],
    reorderLevel: {
      type: Number,
      default: 0,
      min: [0, 'Reorder level cannot be negative'],
      validate: {
        validator: Number.isFinite,
        message: 'Reorder level must be a valid number',
      },
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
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

productSchema.index({ category: 1, isActive: 1 });
productSchema.index({ referenceUnitPricePaise: 1 });
productSchema.index({ preferredSuppliers: 1 });
productSchema.index({ name: 'text', description: 'text', category: 'text' });

productSchema.pre('validate', function normalizeProduct() {
  if (this.sku) {
    this.sku = this.sku.trim().toUpperCase();
  }
  if (this.name) {
    this.name = this.name.trim();
    this.nameNormalized = this.name.toLowerCase();
  }
  if (this.category) {
    this.category = this.category.trim().toLowerCase();
  }
  if (this.currency) {
    this.currency = this.currency.trim().toUpperCase();
  }
  if (Array.isArray(this.preferredSuppliers) && this.preferredSuppliers.length > 0) {
    const seen = new Set();
    this.preferredSuppliers = this.preferredSuppliers.filter((id) => {
      const key = String(id);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
});

const Product = mongoose.models.Product || mongoose.model('Product', productSchema);

export default Product;
