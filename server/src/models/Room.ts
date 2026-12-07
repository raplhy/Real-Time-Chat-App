import { Schema, model, type Document, type Types } from 'mongoose';

export interface RoomDoc extends Document {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description: string;
  createdBy: Types.ObjectId;
  isDefault: boolean;
  sortOrder: number;
  lastMessageAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const roomSchema = new Schema<RoomDoc>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 32,
    },
    slug: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 160,
      default: '',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    sortOrder: {
      type: Number,
      default: 100,
    },
    lastMessageAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

roomSchema.index({ slug: 1 }, { unique: true });
roomSchema.index({ sortOrder: 1, lastMessageAt: -1, createdAt: 1 });

export const Room = model<RoomDoc>('Room', roomSchema);
