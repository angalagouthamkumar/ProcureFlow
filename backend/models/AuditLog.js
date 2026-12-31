import mongoose from 'mongoose';
import { AUDIT_ACTION_VALUES, ENTITY_TYPE_VALUES } from '../utils/constants.js';

const { Schema } = mongoose;

const auditLogSchema = new Schema(
  {
    actor: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    actorRole: {
      type: String,
      trim: true,
      default: null,
    },
    action: {
      type: String,
      required: [true, 'Audit action is required'],
      enum: {
        values: AUDIT_ACTION_VALUES,
        message: 'Invalid audit action',
      },
      index: true,
    },
    entityType: {
      type: String,
      required: [true, 'Entity type is required'],
      enum: {
        values: ENTITY_TYPE_VALUES,
        message: 'Invalid entity type',
      },
      index: true,
    },
    entityId: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    previousState: {
      type: Schema.Types.Mixed,
      default: null,
    },
    updatedState: {
      type: Schema.Types.Mixed,
      default: null,
    },
    requestId: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
      index: true,
    },
    ipAddress: {
      type: String,
      trim: true,
      maxlength: 64,
      default: null,
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: null,
    },
    actionAt: {
      type: Date,
      default: Date.now,
      immutable: true,
      index: true,
    },
  },
  {
    timestamps: false,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        return ret;
      },
    },
  }
);

auditLogSchema.index({ entityType: 1, entityId: 1, actionAt: -1 });
auditLogSchema.index({ actor: 1, actionAt: -1 });
auditLogSchema.index({ action: 1, actionAt: -1 });

// Application-level append-only safeguards
function preventMutation() {
  throw new Error('AuditLog records are immutable and cannot be modified or deleted.');
}

auditLogSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete'],
  preventMutation
);

const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);

export default AuditLog;
