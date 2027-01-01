import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {
  ROLES,
  ROLE_VALUES,
  USER_STATUS,
  USER_STATUS_VALUES,
  REGEX_PATTERNS,
} from '../utils/constants.js';

const { Schema } = mongoose;

const userSchema = new Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [120, 'Name cannot exceed 120 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      trim: true,
      lowercase: true,
      unique: true,
      maxlength: [254, 'Email cannot exceed 254 characters'],
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Please provide a valid email address'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password is required'],
      select: false,
    },
    role: {
      type: String,
      enum: {
        values: ROLE_VALUES,
        message: 'Invalid user role',
      },
      default: ROLES.EMPLOYEE,
      required: true,
      index: true,
    },
    department: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
      index: true,
    },
    supplier: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      default: null,
      index: true,
    },
    employeeId: {
      type: String,
      trim: true,
      uppercase: true,
      sparse: true,
      unique: true,
      maxlength: [40, 'Employee ID cannot exceed 40 characters'],
    },
    phone: {
      type: String,
      trim: true,
      maxlength: [20, 'Phone number cannot exceed 20 characters'],
      validate: {
        validator(val) {
          if (!val) return true;
          return REGEX_PATTERNS.PHONE.test(val);
        },
        message: 'Please provide a valid phone number',
      },
    },
    profileImage: {
      type: String,
      trim: true,
      maxlength: [500, 'Profile image path cannot exceed 500 characters'],
      default: null,
    },
    status: {
      type: String,
      enum: {
        values: USER_STATUS_VALUES,
        message: 'Invalid account status',
      },
      default: USER_STATUS.ACTIVE,
      required: true,
      index: true,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },
    accessChangedAt: { type: Date, select: false },
    tokenVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
    createdBy: {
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
        delete ret.passwordHash;
        delete ret.tokenVersion;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      virtuals: true,
      transform(_doc, ret) {
        delete ret.passwordHash;
        delete ret.tokenVersion;
        delete ret.__v;
        return ret;
      },
    },
  }
);

userSchema.index({ role: 1, status: 1 });
userSchema.index({ department: 1, status: 1 });
userSchema.index({ name: 1 });

userSchema.pre('validate', function validateUserRelationships() {
  if (this.email) {
    this.email = this.email.trim().toLowerCase();
  }
  if (this.role === ROLES.SUPPLIER && this.department) {
    this.invalidate('department', 'Supplier accounts cannot be assigned to an internal department.');
  }
  if (this.role !== ROLES.SUPPLIER && this.supplier) {
    this.invalidate('supplier', 'Only supplier role accounts can be linked to a supplier profile.');
  }
});

userSchema.pre('save', async function hashPasswordIfModified() {
  if (!this.isModified('passwordHash')) return;

  // Avoid double-hashing if already a valid bcrypt hash
  if (typeof this.passwordHash === 'string' && /^\$2[aby]\$\d{2}\$.{53}$/.test(this.passwordHash)) {
    return;
  }

  const saltRounds = Math.max(
    process.env.NODE_ENV === 'test' ? 4 : 10,
    Math.min(15, Number.parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10) || 12)
  );
  this.passwordHash = await bcrypt.hash(this.passwordHash, saltRounds);

  if (!this.isNew) {
    this.passwordChangedAt = new Date(Date.now() - 1000);
    this.tokenVersion = (this.tokenVersion || 0) + 1;
  }
});

userSchema.methods.comparePassword = async function comparePassword(candidatePassword) {
  if (typeof candidatePassword !== 'string' || !this.passwordHash) return false;
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

userSchema.methods.hasPasswordChangedAfter = function hasPasswordChangedAfter(jwtIssuedAtSeconds) {
  if (!this.passwordChangedAt || !jwtIssuedAtSeconds) return false;
  const changedTimestampSeconds = Math.floor(this.passwordChangedAt.getTime() / 1000);
  return jwtIssuedAtSeconds < changedTimestampSeconds;
};

userSchema.methods.isActive = function isActive() {
  return this.status === USER_STATUS.ACTIVE;
};

const User = mongoose.models.User || mongoose.model('User', userSchema);

export default User;
