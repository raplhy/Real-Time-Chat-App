import { Schema, model, type Document, type Types } from 'mongoose';
import { AVATAR_COLORS, type AvatarColor } from '../types/contracts';

export interface UserDoc extends Document {
  _id: Types.ObjectId;
  username: string;
  usernameLower: string;
  email: string;
  passwordHash: string;
  avatarColor: AvatarColor;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDoc>(
  {
    username: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 24,
      match: /^[a-zA-Z0-9_-]+$/,
    },
    usernameLower: {
      type: String,
      required: true,
      lowercase: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    avatarColor: {
      type: String,
      required: true,
      enum: AVATAR_COLORS,
    },
    isDemo: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ usernameLower: 1 }, { unique: true });

export const User = model<UserDoc>('User', userSchema);
