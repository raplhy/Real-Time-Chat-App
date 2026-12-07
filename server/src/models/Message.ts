import { Schema, model, type Document, type Types } from 'mongoose';
import { AVATAR_COLORS, type AvatarColor } from '../types/contracts';

export interface SenderSnapshot {
  username: string;
  avatarColor: AvatarColor;
}

export interface MessageDoc extends Document {
  _id: Types.ObjectId;
  roomId: Types.ObjectId;
  senderId: Types.ObjectId;
  senderSnapshot: SenderSnapshot;
  content: string;
  clientMessageId: string;
  createdAt: Date;
}

const senderSnapshotSchema = new Schema<SenderSnapshot>(
  {
    username: { type: String, required: true },
    avatarColor: { type: String, required: true, enum: AVATAR_COLORS },
  },
  { _id: false }
);

const messageSchema = new Schema<MessageDoc>({
  roomId: {
    type: Schema.Types.ObjectId,
    ref: 'Room',
    required: true,
  },
  senderId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  senderSnapshot: {
    type: senderSnapshotSchema,
    required: true,
  },
  content: {
    type: String,
    required: true,
    minlength: 1,
    maxlength: 2000,
  },
  clientMessageId: {
    type: String,
    required: true,
    trim: true,
    maxlength: 64,
  },
  createdAt: {
    type: Date,
    default: Date.now,
    immutable: true,
  },
});

messageSchema.index({ roomId: 1, createdAt: -1, _id: -1 });
messageSchema.index({ roomId: 1, clientMessageId: 1 }, { unique: true });

export const Message = model<MessageDoc>('Message', messageSchema);
