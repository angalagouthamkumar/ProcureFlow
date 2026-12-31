import mongoose from 'mongoose';
import {
  INVENTORY_STOCK_STATUS,
  INVENTORY_STOCK_STATUS_VALUES,
} from '../utils/constants.js';

const { Schema } = mongoose;

const inventorySchema = new Schema(
  {
    product: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Product reference is required'],
      index: true,
    },
    warehouseLocation: {
      type: String,
      required: [true, 'Warehouse or location identifier is required'],
      trim: true,
      uppercase: true,
      maxlength: [80, 'Warehouse location cannot exceed 80 characters'],
      default: 'MAIN',
    },
    availableQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Available quantity cannot be negative'],
    },
    reservedQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Reserved quantity cannot be negative'],
    },
    damagedQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Damaged quantity cannot be negative'],
    },
    reorderLevel: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Reorder level cannot be negative'],
    },
    lastStockUpdateAt: {
      type: Date,
      default: Date.now,
    },
    stockStatus: {
      type: String,
      enum: {
        values: INVENTORY_STOCK_STATUS_VALUES,
        message: 'Invalid inventory stock status',
      },
      default: INVENTORY_STOCK_STATUS.OUT_OF_STOCK,
      index: true,
    },
    version: {
      type: Number,
      default: 0,
      min: 0,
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

// Unique product per warehouse location
inventorySchema.index({ product: 1, warehouseLocation: 1 }, { unique: true });
inventorySchema.index({ stockStatus: 1, reorderLevel: 1 });
inventorySchema.index({ warehouseLocation: 1, stockStatus: 1 });

inventorySchema.virtual('totalOnHandQuantity').get(function getTotalOnHandQuantity() {
  return (this.availableQuantity || 0) + (this.reservedQuantity || 0);
});

inventorySchema.pre('validate', function syncInventoryStatus() {
  if (this.warehouseLocation) {
    this.warehouseLocation = this.warehouseLocation.trim().toUpperCase();
  }
  if (this.stockStatus === INVENTORY_STOCK_STATUS.DISCONTINUED) return;
  if (this.availableQuantity <= 0) {
    this.stockStatus = INVENTORY_STOCK_STATUS.OUT_OF_STOCK;
  } else if (this.availableQuantity <= this.reorderLevel) {
    this.stockStatus = INVENTORY_STOCK_STATUS.LOW_STOCK;
  } else {
    this.stockStatus = INVENTORY_STOCK_STATUS.IN_STOCK;
  }
});

const Inventory = mongoose.models.Inventory || mongoose.model('Inventory', inventorySchema);

export default Inventory;
