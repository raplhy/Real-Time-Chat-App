import bcrypt from 'bcryptjs';
import { Message } from '../models/Message';
import { Room } from '../models/Room';
import { User, type UserDoc } from '../models/User';
import type { AvatarColor } from '../types/contracts';

interface DemoUserSeed {
  username: string;
  usernameLower: string;
  email: string;
  avatarColor: AvatarColor;
  password: string;
}

interface DefaultRoomSeed {
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
  clientMessageId: string;
  welcomeContent: string;
}

const DEMO_USERS: DemoUserSeed[] = [
  {
    username: 'Alex',
    usernameLower: 'alex',
    email: 'alex@demo.pulsechat.dev',
    avatarColor: '#0D9488',
    password: 'DemoPassword123!',
  },
  {
    username: 'Maya',
    usernameLower: 'maya',
    email: 'maya@demo.pulsechat.dev',
    avatarColor: '#2563EB',
    password: 'DemoPassword123!',
  },
];

const DEFAULT_ROOMS: DefaultRoomSeed[] = [
  {
    name: 'General',
    slug: 'general',
    description: 'Welcome to PulseChat — general team conversation',
    sortOrder: 1,
    clientMessageId: 'seed-general-1',
    welcomeContent: 'Welcome to #general! Say hello or share what you are working on.',
  },
  {
    name: 'Random',
    slug: 'random',
    description: 'Off-topic banter, coffee breaks, and music',
    sortOrder: 2,
    clientMessageId: 'seed-random-1',
    welcomeContent: 'Welcome to #random! Anything goes here.',
  },
  {
    name: 'Engineering',
    slug: 'engineering',
    description: 'Architecture, pull requests, and incident notes',
    sortOrder: 3,
    clientMessageId: 'seed-engineering-1',
    welcomeContent: 'Welcome to #engineering! Share PRs, benchmarks, and debugging notes.',
  },
];

async function upsertDemoUser(seed: DemoUserSeed): Promise<UserDoc> {
  const existing = await User.findOne({ email: seed.email });
  if (existing) {
    return existing;
  }

  const passwordHash = await bcrypt.hash(seed.password, 12);
  return User.create({
    username: seed.username,
    usernameLower: seed.usernameLower,
    email: seed.email,
    passwordHash,
    avatarColor: seed.avatarColor,
    isDemo: true,
  });
}

export async function seedDatabase(): Promise<void> {
  const seededUsers = await Promise.all(DEMO_USERS.map((u) => upsertDemoUser(u)));
  const alex = seededUsers[0];

  for (const roomSeed of DEFAULT_ROOMS) {
    const room = await Room.findOneAndUpdate(
      { slug: roomSeed.slug },
      {
        $setOnInsert: {
          name: roomSeed.name,
          slug: roomSeed.slug,
          description: roomSeed.description,
          createdBy: alex._id,
          isDefault: true,
          sortOrder: roomSeed.sortOrder,
          lastMessageAt: null,
        },
      },
      { upsert: true, new: true }
    );

    const existingMsg = await Message.findOne({
      roomId: room._id,
      clientMessageId: roomSeed.clientMessageId,
    }).lean();

    if (!existingMsg) {
      const created = await Message.create({
        roomId: room._id,
        senderId: alex._id,
        senderSnapshot: {
          username: alex.username,
          avatarColor: alex.avatarColor,
        },
        content: roomSeed.welcomeContent,
        clientMessageId: roomSeed.clientMessageId,
      });

      if (room.lastMessageAt === null) {
        await Room.updateOne(
          { _id: room._id, lastMessageAt: null },
          { $set: { lastMessageAt: created.createdAt } }
        );
      }
    }
  }
}
