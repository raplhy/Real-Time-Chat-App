import type { PresenceUser } from '../types/contracts';

interface RoomUserEntry {
  user: PresenceUser;
  sockets: Set<string>;
}

export interface PresenceMutationResult {
  changed: boolean;
  count: number;
  users: PresenceUser[];
}

export interface RoomPresenceRemovalResult extends PresenceMutationResult {
  roomId: string;
}

function clonePresenceUser(user: PresenceUser): PresenceUser {
  return {
    id: user.id,
    username: user.username,
    avatarColor: user.avatarColor,
  };
}

function comparePresenceUsers(a: PresenceUser, b: PresenceUser): number {
  const lowerDiff = a.username.toLowerCase().localeCompare(b.username.toLowerCase());
  if (lowerDiff !== 0) return lowerDiff;
  const exactDiff = a.username.localeCompare(b.username);
  if (exactDiff !== 0) return exactDiff;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export class PresenceStore {
  private readonly rooms = new Map<string, Map<string, RoomUserEntry>>();

  addSocket(roomId: string, user: PresenceUser, socketId: string): PresenceMutationResult {
    let roomMap = this.rooms.get(roomId);
    if (!roomMap) {
      roomMap = new Map<string, RoomUserEntry>();
      this.rooms.set(roomId, roomMap);
    }

    let entry = roomMap.get(user.id);
    let changed = false;

    if (!entry) {
      entry = {
        user: clonePresenceUser(user),
        sockets: new Set<string>([socketId]),
      };
      roomMap.set(user.id, entry);
      changed = true;
    } else {
      entry.user = clonePresenceUser(user);
      entry.sockets.add(socketId);
    }

    const users = this.getRoomUsers(roomId);
    return {
      changed,
      count: users.length,
      users,
    };
  }

  removeSocket(roomId: string, userId: string, socketId: string): PresenceMutationResult {
    const roomMap = this.rooms.get(roomId);
    if (!roomMap) {
      return { changed: false, count: 0, users: [] };
    }

    const entry = roomMap.get(userId);
    if (!entry) {
      const users = this.getRoomUsers(roomId);
      return { changed: false, count: users.length, users };
    }

    entry.sockets.delete(socketId);
    let changed = false;

    if (entry.sockets.size === 0) {
      roomMap.delete(userId);
      changed = true;
      if (roomMap.size === 0) {
        this.rooms.delete(roomId);
      }
    }

    const users = this.getRoomUsers(roomId);
    return {
      changed,
      count: users.length,
      users,
    };
  }

  removeSocketFromAll(userId: string, socketId: string): RoomPresenceRemovalResult[] {
    const results: RoomPresenceRemovalResult[] = [];

    for (const [roomId, roomMap] of Array.from(this.rooms.entries())) {
      const entry = roomMap.get(userId);
      if (!entry || !entry.sockets.has(socketId)) {
        continue;
      }

      const mutation = this.removeSocket(roomId, userId, socketId);
      results.push({
        roomId,
        ...mutation,
      });
    }

    return results;
  }

  getRoomUsers(roomId: string): PresenceUser[] {
    const roomMap = this.rooms.get(roomId);
    if (!roomMap) {
      return [];
    }

    return Array.from(roomMap.values(), (entry) => clonePresenceUser(entry.user)).sort(
      comparePresenceUsers
    );
  }

  getRoomCount(roomId: string): number {
    return this.rooms.get(roomId)?.size ?? 0;
  }

  getAllRoomCounts(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const [roomId, roomMap] of this.rooms.entries()) {
      counts[roomId] = roomMap.size;
    }
    return counts;
  }

  clear(): void {
    this.rooms.clear();
  }
}
