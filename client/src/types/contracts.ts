export const AVATAR_COLORS = [
  '#0D9488',
  '#2563EB',
  '#0E7490',
  '#7C3AED',
  '#E11D48',
  '#C2410C',
  '#D97706',
  '#047857',
] as const;

export type AvatarColor = (typeof AVATAR_COLORS)[number];

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTH_REQUIRED'
  | 'AUTH_INVALID'
  | 'AUTH_EXPIRED'
  | 'CONFLICT'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

export type SocketErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'NOT_IN_ROOM'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR'
  | 'TIMEOUT';

export interface ErrorEnvelope {
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, string[]>;
  };
}

export interface UserDTO {
  id: string;
  username: string;
  email: string;
  avatarColor: AvatarColor;
  isDemo: boolean;
}

export interface RoomDTO {
  id: string;
  name: string;
  slug: string;
  description: string;
  isDefault: boolean;
  onlineCount: number;
  lastMessageAt: string | null;
  createdAt: string;
}

export interface MessageSenderDTO {
  id: string;
  username: string;
  avatarColor: AvatarColor;
}

export interface MessageDTO {
  id: string;
  roomId: string;
  clientMessageId: string;
  sender: MessageSenderDTO;
  content: string;
  createdAt: string;
  cursor: string;
}

export interface ClientMessage extends MessageDTO {
  status: 'sending' | 'sent' | 'failed';
  errorMessage?: string;
}

export interface PresenceUser {
  id: string;
  username: string;
  avatarColor: AvatarColor;
}

export interface TypingUser {
  id: string;
  username: string;
}

export interface HealthOkResponse {
  status: 'ok';
  db: 'connected';
  uptimeSec: number;
}

export interface HealthDegradedResponse {
  status: 'degraded';
  db: 'disconnected';
}

export interface SocketAckError {
  ok: false;
  error: {
    code: SocketErrorCode;
    message: string;
  };
}

export type RoomJoinAck =
  | {
      ok: true;
      roomId: string;
      onlineUsers: PresenceUser[];
      typingUsers: TypingUser[];
    }
  | SocketAckError;

export type RoomLeaveAck = { ok: true } | SocketAckError;

export type MessageSendAck =
  | {
      ok: true;
      message: MessageDTO;
      isDuplicate?: boolean;
    }
  | SocketAckError;

export interface ClientToServerEvents {
  'room:join': (payload: { roomId: string }, ack?: (res: RoomJoinAck) => void) => void;
  'room:leave': (payload: { roomId: string }, ack?: (res: RoomLeaveAck) => void) => void;
  'message:send': (
    payload: { roomId: string; content: string; clientMessageId: string },
    ack?: (res: MessageSendAck) => void
  ) => void;
  'typing:start': (payload: { roomId: string }) => void;
  'typing:stop': (payload: { roomId: string }) => void;
}

export interface ServerToClientEvents {
  'message:new': (payload: { message: MessageDTO }) => void;
  'presence:room_users': (payload: {
    roomId: string;
    users: PresenceUser[];
    count: number;
  }) => void;
  'room:presence_count': (payload: { roomId: string; count: number }) => void;
  'typing:update': (payload: { roomId: string; typingUsers: TypingUser[] }) => void;
  'room:created': (payload: { room: RoomDTO }) => void;
  'error:event': (payload: { code: string; message: string }) => void;
}

export type InterServerEvents = Record<string, never>;

export interface SocketData {
  user: PresenceUser;
  currentRoomId: string | null;
}
