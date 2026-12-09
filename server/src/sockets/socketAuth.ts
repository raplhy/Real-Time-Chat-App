import { Types } from 'mongoose';
import { AppError } from '../lib/AppError';
import { User } from '../models/User';
import { verifyToken } from '../services/authService';
import type { TypedSocket } from './index';

export async function socketAuthMiddleware(
  socket: TypedSocket,
  next: (err?: Error) => void
): Promise<void> {
  const authRecord = socket.handshake.auth as Record<string, unknown> | undefined;
  const rawToken = authRecord?.token;

  if (typeof rawToken !== 'string' || rawToken.trim().length === 0) {
    next(new Error('AUTH_REQUIRED'));
    return;
  }

  let sub: string;
  try {
    ({ sub } = verifyToken(rawToken.trim()));
  } catch (err) {
    if (err instanceof AppError && err.code === 'AUTH_EXPIRED') {
      next(new Error('AUTH_EXPIRED'));
      return;
    }
    next(new Error('AUTH_INVALID'));
    return;
  }

  if (!Types.ObjectId.isValid(sub)) {
    next(new Error('AUTH_INVALID'));
    return;
  }

  try {
    const user = await User.findById(sub).select('username avatarColor').lean();
    if (!user) {
      next(new Error('AUTH_INVALID'));
      return;
    }

    socket.data.user = {
      id: user._id.toString(),
      username: user.username,
      avatarColor: user.avatarColor,
    };
    socket.data.currentRoomId = null;
    next();
  } catch {
    next(new Error('AUTH_INVALID'));
  }
}
