import mongoose from 'mongoose';

const { Schema } = mongoose;

const idempotencyKeySchema = new Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      minlength: 8,
      maxlength: 128,
    },
    scope: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    actor: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    requestHash: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
    },
    responseStatus: {
      type: Number,
      required: true,
    },
    responseBody: {
      type: Schema.Types.Mixed,
      required: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      expires: 7 * 24 * 60 * 60, // 7-day TTL
    },
  },
  {
    timestamps: false,
    versionKey: false,
  }
);

idempotencyKeySchema.index({ key: 1, scope: 1, actor: 1 }, { unique: true });

const IdempotencyKey =
  mongoose.models.IdempotencyKey || mongoose.model('IdempotencyKey', idempotencyKeySchema);

export default IdempotencyKey;
