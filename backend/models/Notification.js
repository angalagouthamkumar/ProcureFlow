import mongoose from 'mongoose';
import {
  NOTIFICATION_TYPES,
  NOTIFICATION_TYPE_VALUES,
  ENTITY_TYPE_VALUES,
} from '../utils/constants.js';

const { Schema } = mongoose;

const notificationSchema = new Schema(
  {
    recipient: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Recipient is required'],
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Notification title is required'],
      trim: true,
      maxlength: [160, 'Title cannot exceed 160 characters'],
    },
    message: {
      type: String,
      required: [true, 'Notification message is required'],
      trim: true,
      maxlength: [1000, 'Message cannot exceed 1000 characters'],
    },
    type: {
      type: String,
      enum: {
        values: NOTIFICATION_TYPE_VALUES,
        message: 'Invalid notification type',
      },
      default: NOTIFICATION_TYPES.INFO,
      index: true,
    },
    relatedEntityType: {
      type: String,
      enum: {
        values: ENTITY_TYPE_VALUES,
        message: 'Invalid related entity type',
      },
      default: undefined,
    },
    relatedEntityId: {
      type: Schema.Types.ObjectId,
      default: null,
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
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

// Optimized for unread inbox queries sorted newest-first
notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, createdAt: -1 });

notificationSchema.pre('validate', function syncReadTimestamp() {
  if (this.isRead && !this.readAt) {
    this.readAt = new Date();
  }
  if (!this.isRead) {
    this.readAt = null;
  }
});

const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);

export default Notification;
