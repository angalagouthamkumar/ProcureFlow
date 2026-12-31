import mongoose from 'mongoose';
import { STOCK_MOVEMENT_TYPE_VALUES, ENTITY_TYPE_VALUES } from '../utils/constants.js';

const { Schema } = mongoose;

const stockMovementSchema = new Schema(
  {
    product: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true,
    },
    inventory: {
      type: Schema.Types.ObjectId,
      ref: 'Inventory',
      required: true,
      index: true,
    },
    warehouseLocation: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 80,
    },
    type: {
      type: String,
      required: true,
      enum: STOCK_MOVEMENT_TYPE_VALUES,
      index: true,
    },
    quantityDelta: {
      type: Number,
      required: true,
    },
    previousAvailable: {
      type: Number,
      required: true,
      min: 0,
    },
    newAvailable: {
      type: Number,
      required: true,
      min: 0,
    },
    referenceType: {
      type: String,
      enum: ENTITY_TYPE_VALUES,
      default: undefined,
    },
    referenceId: {
      type: Schema.Types.ObjectId,
      default: null,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    performedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    requestId: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true,
      index: true,
    },
  },
  {
    timestamps: false,
    versionKey: false,
  }
);

stockMovementSchema.index({ inventory: 1, createdAt: -1 });
stockMovementSchema.index({ product: 1, warehouseLocation: 1, createdAt: -1 });
stockMovementSchema.index({ referenceType: 1, referenceId: 1 });

function preventMutation() {
  throw new Error('StockMovement records are immutable and cannot be modified or deleted.');
}

stockMovementSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete'],
  preventMutation
);

const StockMovement =
  mongoose.models.StockMovement || mongoose.model('StockMovement', stockMovementSchema);

export default StockMovement;
