import mongoose from 'mongoose';
import { GOODS_RECEIPT_STATUS, GOODS_RECEIPT_STATUS_VALUES } from '../utils/constants.js';

const { Schema } = mongoose;

const receiptItemSchema = new Schema(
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
    orderedQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    receivedQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    acceptedQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    rejectedQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    damagedQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    inspectionNotes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
  },
  { _id: false }
);

const goodsReceiptSchema = new Schema(
  {
    receiptNumber: {
      type: String,
      required: [true, 'Goods receipt number is required'],
      trim: true,
      uppercase: true,
      unique: true,
      maxlength: 40,
    },
    purchaseOrder: {
      type: Schema.Types.ObjectId,
      ref: 'PurchaseOrder',
      required: [true, 'Purchase order reference is required'],
      index: true,
    },
    supplier: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      required: [true, 'Supplier reference is required'],
      index: true,
    },
    items: {
      type: [receiptItemSchema],
      validate: {
        validator(arr) {
          return Array.isArray(arr) && arr.length > 0;
        },
        message: 'At least one received item is required',
      },
    },
    receiptDate: {
      type: Date,
      required: [true, 'Receipt date is required'],
      default: Date.now,
    },
    deliveryNoteNumber: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    warehouseLocation: {
      type: String,
      trim: true,
      maxlength: 120,
      default: 'MAIN',
    },
    receivedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Receiver reference is required'],
    },
    inspectionSummary: {
      type: String,
      trim: true,
      maxlength: 1500,
      default: '',
    },
    status: {
      type: String,
      enum: {
        values: GOODS_RECEIPT_STATUS_VALUES,
        message: 'Invalid goods receipt status',
      },
      default: GOODS_RECEIPT_STATUS.RECEIVED,
      index: true,
    },
    inventoryUpdated: {
      type: Boolean,
      default: false,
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

goodsReceiptSchema.index({ purchaseOrder: 1, receiptDate: -1 });
goodsReceiptSchema.index({ supplier: 1, receiptDate: -1 });

goodsReceiptSchema.pre('validate', function validateReceiptQuantities() {
  if (this.receiptNumber) {
    this.receiptNumber = this.receiptNumber.trim().toUpperCase();
  }
  if (Array.isArray(this.items)) {
    this.items.forEach((item, index) => {
      const reconciled = (item.acceptedQuantity || 0) + (item.rejectedQuantity || 0);
      if (Math.abs(reconciled - (item.receivedQuantity || 0)) > 1e-6) {
        this.invalidate(
          `items.${index}.acceptedQuantity`,
          'Accepted quantity plus rejected quantity must equal received quantity.'
        );
      }
    });
  }
});

const GoodsReceipt =
  mongoose.models.GoodsReceipt || mongoose.model('GoodsReceipt', goodsReceiptSchema);

export default GoodsReceipt;
