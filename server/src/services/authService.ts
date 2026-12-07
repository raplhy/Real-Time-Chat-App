import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env';
import { AppError } from '../lib/AppError';
import { User, type UserDoc } from '../models/User';
import { AVATAR_COLORS, type AvatarColor, type UserDTO } from '../types/contracts';

export const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(24, 'Username must be at most 24 characters')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Username may only contain letters, numbers, _ and -'),
  email: z.string().trim().email('Invalid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Invalid email address'),
  password: z.string().min(8).max(72),
});

export const demoLoginSchema = z.object({
  account: z.enum(['alex', 'maya']),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type DemoAccount = z.infer<typeof demoLoginSchema>['account'];

export interface AuthResult {
  token: string;
  user: UserDTO;
}

type UserLike = Pick<UserDoc, 'username' | 'email' | 'avatarColor' | 'isDemo'> & {
  _id: Types.ObjectId;
};

export function pickAvatarColor(usernameLower: string): AvatarColor {
  let sum = 0;
  for (let i = 0; i < usernameLower.length; i += 1) {
    sum = (sum * 31 + usernameLower.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

export function toUserDTO(doc: UserLike): UserDTO {
  return {
    id: doc._id.toString(),
    username: doc.username,
    email: doc.email,
    avatarColor: doc.avatarColor,
    isDemo: doc.isDemo,
  };
}

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function verifyToken(token: string): { sub: string } {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || typeof payload.sub !== 'string' || !payload.sub) {
      throw new AppError(401, 'AUTH_INVALID', 'Invalid authentication token');
    }
    return { sub: payload.sub };
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof jwt.TokenExpiredError) {
      throw new AppError(401, 'AUTH_EXPIRED', 'Session token has expired');
    }
    throw new AppError(401, 'AUTH_INVALID', 'Invalid authentication token');
  }
}

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 11000;
}

export async function register(input: RegisterInput): Promise<AuthResult> {
  const email = input.email.trim().toLowerCase();
  const username = input.username.trim();
  const usernameLower = username.toLowerCase();

  const [emailTaken, usernameTaken] = await Promise.all([
    User.exists({ email }),
    User.exists({ usernameLower }),
  ]);
  if (emailTaken || usernameTaken) {
    const details: Record<string, string[]> = {};
    if (emailTaken) details.email = ['Email is already registered'];
    if (usernameTaken) details.username = ['Username is already taken'];
    throw new AppError(409, 'CONFLICT', 'Email or username already in use', details);
  }

  const passwordHash = await bcrypt.hash(input.password, 12);
  try {
    const doc = await User.create({
      username,
      usernameLower,
      email,
      passwordHash,
      avatarColor: pickAvatarColor(usernameLower),
      isDemo: false,
    });
    return { token: signToken(doc._id.toString()), user: toUserDTO(doc) };
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new AppError(409, 'CONFLICT', 'Email or username already in use', {
        account: ['Email or username already in use'],
      });
    }
    throw err;
  }
}

export async function login(input: LoginInput): Promise<AuthResult> {
  const invalid = () => new AppError(401, 'AUTH_INVALID', 'Invalid email or password');
  const doc = await User.findOne({ email: input.email.trim().toLowerCase() })
    .select('+passwordHash')
    .lean();
  if (!doc) throw invalid();
  const ok = await bcrypt.compare(input.password, doc.passwordHash);
  if (!ok) throw invalid();
  return { token: signToken(doc._id.toString()), user: toUserDTO(doc) };
}

export async function demoLogin(account: DemoAccount): Promise<AuthResult> {
  if (!env.ENABLE_DEMO_LOGIN || process.env.ENABLE_DEMO_LOGIN === 'false') {
    throw new AppError(403, 'AUTH_INVALID', 'Demo login is disabled');
  }
  const doc = await User.findOne({ usernameLower: account, isDemo: true }).lean();
  if (!doc) throw new AppError(401, 'AUTH_INVALID', 'Demo account is not available');
  return { token: signToken(doc._id.toString()), user: toUserDTO(doc) };
}

export async function getUserById(id: string): Promise<UserDTO> {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError(401, 'AUTH_INVALID', 'Invalid authentication token');
  }
  const doc = await User.findById(id).lean();
  if (!doc) throw new AppError(401, 'AUTH_INVALID', 'Invalid authentication token');
  return toUserDTO(doc);
}
