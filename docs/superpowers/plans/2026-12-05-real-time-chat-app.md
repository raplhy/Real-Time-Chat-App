# PulseChat — Real-Time MERN Chat App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build PulseChat, a portfolio-grade real-time MERN + Socket.io public-room chat application across 7 consecutive 3-hour daily sprints (Mon Dec 7 – Sun Dec 13, 2026) with incremental Vitest TDD in every sprint.

**Architecture:** Single Git repository with self-contained TypeScript `server/` (Express + Mongoose + Socket.io + Zod) and `client/` (Vite + React 18 + Tailwind CSS + Zustand) packages. Services own all business logic and MongoDB queries so REST controllers and Socket.io handlers share one source of truth; Zustand stores interact with a singleton `socketService.ts` via `getState()` to eliminate stale closures and isolate typing re-renders.

**Tech Stack:** Node.js 20+, TypeScript 5+, Express 4, Socket.io 4, MongoDB / Mongoose 8, Zod, `bcryptjs` (cost 12), `jsonwebtoken` (HS256), `helmet`, `cors`, `express-rate-limit`, React 18, Vite, Tailwind CSS, Zustand, `lucide-react`, `react-router-dom`, Vitest, Supertest, `socket.io-client`, `mongodb-memory-server`, `@testing-library/react`.

**Spec:** `docs/PRD.md`

---

## Global Constraints

- **Repo & Tooling:** TypeScript strict mode in self-contained `client/` and `server/` directories (no npm workspaces, no external UI component kits like MUI/Chakra/AntD).
- **JWT Storage:** Strictly `sessionStorage` under key `pulsechat_token` (never `localStorage`, never cookies); `HS256`, `24h` expiry, `JWT_SECRET.length >= 32` enforced on startup.
- **Canonical Wire DTOs:** Every REST response and Socket event uses `id` and `sender: { id, username, avatarColor }` (never raw `_id`, `senderId`, `senderSnapshot`, or `passwordHash`).
- **MongoDB Idempotency & Ordering:** `messages` has unique compound index `{ roomId: 1, clientMessageId: 1 }` and cursor index `{ roomId: 1, createdAt: -1, _id: -1 }`; `rooms` has `{ slug: 1 }` unique and `{ sortOrder: 1, lastMessageAt: -1, createdAt: 1 }` (`#general=1`, `#random=2`, `#engineering=3`, user rooms=`100`).
- **Plain-Text XSS & Payloads:** Never use `dangerouslySetInnerHTML`; strip ASCII control chars `[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]` on server without HTML-entity-encoding into MongoDB; cap Express JSON and Socket `maxHttpBufferSize` at `16kb`.
- **Dark Mode Palette (Default, WCAG AA ≥ 4.5:1):** Canvas `#0B0F17`, Sidebar `#111827`, Surface `#1A2234`, Hover `#232E45`, Border `#263147`, Primary text `#F8FAFC`, Secondary `#94A3B8`, Muted `#8B9BB4`, Own bubble/CTA `#0D6B63` (`#FFFFFF` text), Bright accent `#2DD4BF`.
- **Test Isolation:** Server tests run exclusively against `mongodb-memory-server` (or `MONGODB_TEST_URI` whose DB name ends with `_test`/`-test`); startup guard throws immediately on any non-test URI. Zero open timers/handles on exit.
- **Hard Scope Exclusions:** No private rooms, no 1:1 DMs, no file uploads, no read receipts, no OAuth/email verification, no Redis adapter, no `.skip()` pagination.

---

## Review Focus

Five implied input classes / failure modes pinned explicitly by tests inside their owning tasks:

1. **Control-character / whitespace-only payloads** (`"\u0000\u0007  \n\t"`) sent to `POST /api/rooms` or `message:send` must reject with `VALIDATION_ERROR` after stripping/trimming instead of saving invisible records → pinned in **Task 4** & **Task 7**.
2. **Malformed composite cursors, mutually exclusive cursors, or invalid `ObjectId` route params** (`GET /api/rooms/not-an-id/messages`, `?beforeCursor=bad`, `?beforeCursor=x&afterCursor=y`) must return `400 VALIDATION_ERROR` instead of `500 CastError` → pinned in **Task 4** & **Task 9**.
3. **Valid, unexpired JWT belonging to a deleted user** must be rejected with `401 AUTH_INVALID` on `GET /api/auth/me` and `AUTH_INVALID` on Socket handshake rather than throwing on `null.username` → pinned in **Task 2** & **Task 6**.
4. **Same-millisecond `createdAt` tie across a pagination boundary** must tie-break cleanly on `_id` with zero skipped or duplicated messages in both `beforeCursor` and `afterCursor` modes → pinned in **Task 9**.
5. **Multi-tab same-user typing tab close** (User A connected on Tab 1 + Tab 2 in `#general`, types in Tab 1, closes Tab 1): typing must clear immediately on Tab 1 disconnect without waiting 4s while `presenceStore` keeps User A online via Tab 2 → pinned in **Task 11**.

---

## File Structure

```text
Real-Time-Chat-App/
├── package.json                                  # Concurrent dev runner (client + server)
├── .gitignore
├── README.md                                     # Portfolio showcase + live links + demo guide (Task 15)
├── server/
│   ├── package.json, tsconfig.json, vitest.config.ts, .env.example
│   ├── src/
│   │   ├── server.ts                             # Boot DB, seed, HTTP + Socket.io, graceful shutdown
│   │   ├── app.ts                                # Pure Express factory createApp()
│   │   ├── config/{env,db}.ts                    # Zod env validation + Mongoose lifecycle
│   │   ├── lib/{AppError,sanitize}.ts            # Typed domain errors + plain-text control-char normalizer
│   │   ├── types/{contracts,express.d}.ts        # Canonical DTOs + Socket event maps + req.user
│   │   ├── models/{User,Room,Message}.ts         # Mongoose schemas + performance/idempotency indexes
│   │   ├── middleware/{auth,validate,rateLimiter,errorHandler}.ts
│   │   ├── services/{seedService,authService,roomService,messageService}.ts
│   │   ├── controllers/{healthController,authController,roomController,messageController}.ts
│   │   ├── routes/{index,authRoutes,roomRoutes}.ts
│   │   └── sockets/{index,socketAuth,presenceStore,typingStore,socketRateLimiter,handlers}.ts
│   └── tests/{setup,seed-health,auth,rooms,socket-auth-rooms,realtime-messaging,pagination,presence,typing,security-ratelimit}.test.ts
└── client/
    ├── package.json, tsconfig.json, vite.config.ts, vitest.config.ts, vercel.json, .env.example, index.html
    └── src/
        ├── main.tsx, App.tsx, index.css, setupTests.ts
        ├── types/contracts.ts                    # Mirrored DTOs + ClientMessage + Socket contracts
        ├── lib/{api,socketService,formatters}.ts + formatters.test.ts
        ├── stores/{useAuthStore,useSocketStore,useChatStore}.ts + 5 focused store test suites
        ├── pages/{LoginPage,RegisterPage,ChatPage}.tsx
        └── components/
            ├── layout/{Sidebar,MobileDrawer,ConnectionBanner}.tsx
            ├── rooms/{RoomItem,CreateRoomModal}.tsx
            └── chat/{ChatHeader,PresencePopover,MessageList,MessageBubble,TypingIndicator,MessageComposer}.tsx + a11y.test.tsx
```

---

## Sprint 1 — Mon Dec 7, 2026 (3 Hours): Foundation, Vitest Harnesses, Models, Seed & Auth Slice

### Task 1: Repo Scaffold, Config, Models, Seed & Isolated Server Vitest Harness

**Files:**
- Create: `package.json`, `.gitignore`
- Create: `server/package.json`, `server/tsconfig.json`, `server/vitest.config.ts`, `server/.env.example`
- Create: `server/src/config/env.ts`, `server/src/config/db.ts`
- Create: `server/src/lib/AppError.ts`, `server/src/types/contracts.ts`, `server/src/types/express.d.ts`
- Create: `server/src/models/User.ts`, `server/src/models/Room.ts`, `server/src/models/Message.ts`
- Create: `server/src/services/seedService.ts`, `server/src/controllers/healthController.ts`
- Create: `server/src/app.ts`, `server/src/server.ts`
- Test: `server/tests/setup.ts`, `server/tests/seed-health.test.ts`

**Interfaces:**
- Produces:
  - `env` (`parseEnv(source?: NodeJS.ProcessEnv)` returning `{ NODE_ENV, PORT, MONGODB_URI, JWT_SECRET, JWT_EXPIRES_IN, CLIENT_ORIGINS: string[], ENABLE_DEMO_LOGIN: boolean }`)
  - `AppError(statusCode: number, code: ErrorCode, message: string, details?: Record<string, string[]>)`
  - Mongoose models `User`, `Room`, `Message` with all indexes from PRD Section 3.4 (`Room.sortOrder`, unique `{ roomId: 1, clientMessageId: 1 }`)
  - `seedDatabase(): Promise<void>` (idempotent: seeds demo `Alex` & `Maya`, `#general` `sortOrder: 1`, `#random` `sortOrder: 2`, `#engineering` `sortOrder: 3`, and 1 starter message per default room with deterministic `clientMessageId` `"seed-general-1"`, `"seed-random-1"`, `"seed-engineering-1"`)
  - `createApp(opts?: { enableRateLimit?: boolean }): Express` (mounts `helmet`, `cors`, `express.json({ limit: '16kb' })`, `/api/health`)
  - `assertSafeTestDbUri(uri: string): void` and Vitest lifecycle in `server/tests/setup.ts` (`mongodb-memory-server`)

- [ ] **Step 1: Scaffold root & `server/` package configs and Vitest setup**
  Initialize root `package.json` (`"dev": "concurrently \"npm --prefix server run dev\" \"npm --prefix client run dev\""`), `.gitignore`, `server/package.json` (scripts: `dev` via `tsx watch src/server.ts`, `build` via `tsc`, `start` via `node dist/server.js`, `typecheck` via `tsc --noEmit`, `test` via `vitest run`), `server/tsconfig.json`, `server/vitest.config.ts` (`environment: 'node'`, `testTimeout: 20000`, `fileParallelism: false`), and `server/.env.example`. Install server dependencies.

- [ ] **Step 2: Write the failing test in `server/tests/seed-health.test.ts`**
```typescript
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { Message } from '../src/models/Message';
import { Room } from '../src/models/Room';
import { User } from '../src/models/User';
import { seedDatabase } from '../src/services/seedService';
import { assertSafeTestDbUri } from './setup';

describe('Task 1: Safety guard, health check & idempotent seed', () => {
  it('rejects non-test production Mongo URIs', () => {
    expect(() => assertSafeTestDbUri('mongodb+srv://u:p@cluster.mongodb.net/pulsechat')).toThrow();
    expect(() => assertSafeTestDbUri('mongodb://127.0.0.1:27017/pulsechat_test')).not.toThrow();
  });

  it('GET /api/health returns 200 with connected db', async () => {
    const res = await request(createApp()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'connected' });
    expect(typeof res.body.uptimeSec).toBe('number');
  });

  it('seedDatabase is idempotent and enforces unique (roomId, clientMessageId)', async () => {
    await seedDatabase();
    await seedDatabase();
    expect(await User.countDocuments({ isDemo: true })).toBe(2);
    const rooms = await Room.find().sort({ sortOrder: 1 }).lean();
    expect(rooms.map((r) => [r.slug, r.sortOrder])).toEqual([
      ['general', 1],
      ['random', 2],
      ['engineering', 3],
    ]);
    expect(await Message.countDocuments()).toBe(3);
    const sample = await Message.findOne().lean();
    await expect(
      Message.create({
        roomId: sample!.roomId,
        senderId: sample!.senderId,
        senderSnapshot: sample!.senderSnapshot,
        content: 'dup',
        clientMessageId: sample!.clientMessageId,
      })
    ).rejects.toMatchObject({ code: 11000 });
  });
});
```

- [ ] **Step 3: Run test to verify it fails**
  Run: `npm --prefix server test -- tests/seed-health.test.ts`
  Expected: FAIL (cannot resolve modules `../src/app`, `../src/services/seedService`, etc.).

- [ ] **Step 4: Implement config, models, `seedService`, `healthController`, `app.ts`, `server.ts`, and `tests/setup.ts`**
  - `server/src/config/env.ts`: `parseEnv` with Zod (`JWT_SECRET.min(32)`, `CLIENT_ORIGIN` split on `,`, rejects `*` when `NODE_ENV === 'production'`).
  - `server/src/lib/AppError.ts` & `server/src/types/contracts.ts`: canonical DTOs (`UserDTO`, `RoomDTO`, `MessageDTO`, `PresenceUser`, `TypingUser`, `ErrorCode`) and Socket typed maps.
  - `server/src/models/{User,Room,Message}.ts`: exact fields, constraints, and indexes from PRD Section 3.4 (`Room` includes `sortOrder: { type: Number, default: 100 }` and `{ sortOrder: 1, lastMessageAt: -1, createdAt: 1 }`; `Message` includes unique `{ roomId: 1, clientMessageId: 1 }` and `{ roomId: 1, createdAt: -1, _id: -1 }`).
  - `server/src/services/seedService.ts`: `seedDatabase()` upserts `Alex` (`alex@demo.pulsechat.dev`, `isDemo: true`) and `Maya` (`maya@demo.pulsechat.dev`, `isDemo: true`) with `bcryptjs` cost 12 hashes, upserts `#general`/`#random`/`#engineering` (`isDefault: true`, `sortOrder: 1/2/3`), and upserts 1 welcome message per default room using `clientMessageId` `"seed-<slug>-1"`.
  - `server/src/controllers/healthController.ts` & `server/src/app.ts` & `server/src/server.ts`.
  - `server/tests/setup.ts`: exports `assertSafeTestDbUri` (allows `mongodb-memory-server` or URIs whose DB name ends with `_test`/`-test`), starts `MongoMemoryServer` in `beforeAll`, calls `syncIndexes()` on models, wipes collections between tests in `beforeEach`, disconnects and stops `MongoMemoryServer` in `afterAll`.

- [ ] **Step 5: Run test and typecheck to verify pass**
  Run: `npm --prefix server test -- tests/seed-health.test.ts`
  Expected: PASS (3/3 tests, clean exit with no open handles).
  Run: `npm --prefix server run typecheck`
  Expected: Exit code 0.

- [ ] **Step 6: Commit**
  ```bash
  git add package.json .gitignore server/
  git commit -m "feat(server): scaffold express app, mongoose models, idempotent seed, and isolated vitest harness"
  ```

---

### Task 2: Backend Auth REST API (`register`, `login`, `demo`, `me`) & Core Middleware

**Files:**
- Create: `server/src/middleware/validate.ts`, `server/src/middleware/auth.ts`, `server/src/middleware/errorHandler.ts`
- Create: `server/src/services/authService.ts`, `server/src/controllers/authController.ts`
- Create: `server/src/routes/authRoutes.ts`, `server/src/routes/index.ts`
- Modify: `server/src/app.ts` (mount `/api` router + `errorHandler`)
- Test: `server/tests/auth.test.ts`

**Interfaces:**
- Consumes: `User`, `AppError`, `env`, `seedDatabase`, `createApp`
- Produces:
  - `authService`: `register(input): Promise<{ token: string; user: UserDTO }>`, `login(input): Promise<{ token: string; user: UserDTO }>`, `demoLogin(account: 'alex' | 'maya'): Promise<{ token: string; user: UserDTO }>`, `getUserById(id: string): Promise<UserDTO>`, `verifyToken(token: string): { sub: string }`, `toUserDTO(doc): UserDTO`
  - `requireAuth` Express middleware (sets `req.user: UserDTO` or throws `401 AUTH_REQUIRED` / `AUTH_INVALID` / `AUTH_EXPIRED`)
  - `validateBody(schema)` / `validateQuery(schema)` Zod middleware
  - `errorHandler` Express error middleware returning canonical `{ error: { code, message, details? } }`

- [ ] **Step 1: Write the failing test in `server/tests/auth.test.ts`**
```typescript
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { User } from '../src/models/User';
import { seedDatabase } from '../src/services/seedService';

describe('Task 2: Auth REST API', () => {
  const app = createApp();
  beforeEach(async () => { await seedDatabase(); });

  it('registers user with cost-12 bcrypt hash, returns UserDTO without passwordHash, and rejects duplicates', async () => {
    const res = await request(app).post('/api/auth/register').send({
      username: 'Jane_Dev',
      email: 'JANE@Example.com',
      password: 'Password123',
    });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user).toMatchObject({ username: 'Jane_Dev', email: 'jane@example.com', isDemo: false });
    expect(res.body.user.passwordHash).toBeUndefined();
    const raw = await User.findById(res.body.user.id).select('+passwordHash').lean();
    expect(raw?.passwordHash).toMatch(/^\$2[ab]\$12\$/);

    const dup = await request(app).post('/api/auth/register').send({
      username: 'jane_dev',
      email: 'other@example.com',
      password: 'Password123',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('CONFLICT');
  });

  it('logs in valid user, rejects bad password with generic 401, and signs in demo alex/maya', async () => {
    await request(app).post('/api/auth/register').send({ username: 'Bob', email: 'bob@test.com', password: 'Password123' });
    const bad = await request(app).post('/api/auth/login').send({ email: 'bob@test.com', password: 'wrongpassword' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.message).toBe('Invalid email or password');

    const demo = await request(app).post('/api/auth/demo').send({ account: 'alex' });
    expect(demo.status).toBe(200);
    expect(demo.body.user).toMatchObject({ username: 'Alex', isDemo: true });
  });

  it('GET /api/auth/me validates Bearer token and rejects deleted user with 401 [Review Focus #3]', async () => {
    const reg = await request(app).post('/api/auth/register').send({ username: 'TempUser', email: 'temp@test.com', password: 'Password123' });
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${reg.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.id).toBe(reg.body.user.id);

    await User.deleteOne({ _id: reg.body.user.id });
    const deleted = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${reg.body.token}`);
    expect(deleted.status).toBe(401);
    expect(deleted.body.error.code).toBe('AUTH_INVALID');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --prefix server test -- tests/auth.test.ts`
  Expected: FAIL (`404` on `/api/auth/register`).

- [ ] **Step 3: Implement `authService`, `validate`, `auth`, `errorHandler`, `authController`, and `authRoutes`**
  - `authService.ts`: Zod rules (`username` 3–24 `/^[a-zA-Z0-9_-]+$/`, `email`, `password` 8–72), deterministic `avatarColor` from 8 WCAG-checked dark-theme badge hexes, `bcryptjs.hash(password, 12)`, `jwt.sign({ sub: user.id }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: env.JWT_EXPIRES_IN })`, `demoLogin` rejects with `403` when `!env.ENABLE_DEMO_LOGIN`.
  - `auth.ts`: parses `Authorization: Bearer <token>`, maps `TokenExpiredError` to `AUTH_EXPIRED`, verifies user exists in MongoDB via `.lean()` (rejects deleted users with `401 AUTH_INVALID`), binds `req.user`.
  - `errorHandler.ts`: maps `AppError`, Zod errors (`400 VALIDATION_ERROR` with `details`), Mongoose `CastError` (`400 VALIDATION_ERROR`), and `11000` (`409 CONFLICT`) to canonical `{ error: { code, message, details? } }`.

- [ ] **Step 4: Run tests and typecheck to verify pass**
  Run: `npm --prefix server test`
  Expected: PASS (all tests in `seed-health.test.ts` and `auth.test.ts`).

- [ ] **Step 5: Commit**
  ```bash
  git add server/src/ server/tests/auth.test.ts
  git commit -m "feat(server): add auth rest endpoints, jwt middleware, and canonical error handler"
  ```

---

### Task 3: Client Scaffold, Dark Theme Tokens, API Client, `useAuthStore` (`sessionStorage`) & Auth Pages

**Files:**
- Create: `client/package.json`, `client/tsconfig.json`, `client/vite.config.ts`, `client/vitest.config.ts`, `client/.env.example`, `client/index.html`
- Create: `client/src/main.tsx`, `client/src/index.css`, `client/src/setupTests.ts`, `client/src/types/contracts.ts`
- Create: `client/src/lib/api.ts`, `client/src/stores/useAuthStore.ts`
- Create: `client/src/pages/LoginPage.tsx`, `client/src/pages/RegisterPage.tsx`, `client/src/pages/ChatPage.tsx`, `client/src/App.tsx`
- Test: `client/src/stores/useAuthStore.test.ts`

**Interfaces:**
- Consumes: REST `/api/auth/{register,login,demo,me}`
- Produces:
  - `TOKEN_STORAGE_KEY = 'pulsechat_token'` (strictly `window.sessionStorage`)
  - `apiFetch<T>(path: string, opts?: RequestInit & { skipAuth?: boolean }): Promise<T>` + `ApiError(status, code, message, details?)` + cold-start callback when any auth/rooms fetch exceeds `3000ms`
  - `useAuthStore`: `{ user, token, status, authBanner, hydrate, login, register, demoLogin, logout }`

- [ ] **Step 1: Scaffold `client/` with Vite + React 18 + TS + Tailwind CSS + Zustand + Vitest**
  Configure `client/package.json` (scripts: `dev`, `build`, `typecheck`, `test: "vitest run"`), `client/vitest.config.ts` (`environment: 'jsdom'`, `setupFiles: './src/setupTests.ts'`), `client/index.html`, `client/.env.example`, and dark-mode CSS custom properties in `client/src/index.css` matching PRD Section 5.1 hex tokens exactly. Install client dependencies.

- [ ] **Step 2: Write the failing test in `client/src/stores/useAuthStore.test.ts`**
```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore, TOKEN_STORAGE_KEY } from './useAuthStore';

describe('Task 3: useAuthStore sessionStorage isolation', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    useAuthStore.setState({ user: null, token: null, status: 'idle', authBanner: null });
    vi.restoreAllMocks();
  });

  it('demoLogin stores JWT exclusively in sessionStorage (never localStorage)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ token: 'jwt-alex', user: { id: 'u1', username: 'Alex', email: 'alex@demo.pulsechat.dev', avatarColor: '#0D9488', isDemo: true } }),
    }));
    await useAuthStore.getState().demoLogin('alex');
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBe('jwt-alex');
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('hydrate clears sessionStorage and sets expiry banner on 401', async () => {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, 'expired-jwt');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: { code: 'AUTH_EXPIRED', message: 'Expired' } }),
    }));
    await useAuthStore.getState().hydrate();
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(useAuthStore.getState().authBanner).toContain('Session expired');
  });
});
```

- [ ] **Step 3: Run test to verify it fails**
  Run: `npm --prefix client test -- src/stores/useAuthStore.test.ts`
  Expected: FAIL (cannot resolve `./useAuthStore`).

- [ ] **Step 4: Implement `contracts.ts`, `api.ts`, `useAuthStore.ts`, `LoginPage.tsx`, `RegisterPage.tsx`, placeholder `ChatPage.tsx`, and `App.tsx`**
  - `client/src/types/contracts.ts`: mirrors `server/src/types/contracts.ts` plus `ClientMessage extends MessageDTO`.
  - `client/src/lib/api.ts`: attaches `Authorization: Bearer <sessionStorage token>`, parses `ErrorEnvelope` into `ApiError`, triggers a cold-start subscriber if request stays pending `> 3000ms`.
  - `LoginPage.tsx`: dark-mode card (`#111827` surface, `#263147` border), email/password form + `"Quick Demo (Multi-Tab Ready)"` buttons (**Sign in as Alex**, **Sign in as Maya**) gated by `import.meta.env.VITE_ENABLE_DEMO_LOGIN !== 'false'`.
  - `RegisterPage.tsx`: inline validation + error envelope field feedback.
  - `ChatPage.tsx`: protected Sprint 1 shell displaying authenticated username + Logout button; `App.tsx` runs `hydrate()` on mount with centered `PulseChat` spinner while `status === 'hydrating'`.

- [ ] **Step 5: Run client tests & typecheck**
  Run: `npm --prefix client test`
  Expected: PASS (2/2 tests).
  Run: `npm --prefix client run typecheck`
  Expected: Exit code 0.

- [ ] **Step 6: Commit (End of Sprint 1 Vertical Slice)**
  ```bash
  git add client/
  git commit -m "feat(client): scaffold dark-mode react app, sessionStorage auth store, and login/register pages"
  ```

---

## Sprint 2 — Tue Dec 8, 2026 (3 Hours): Rooms REST API, Dark-Mode App Shell & Room Navigation

### Task 4: Rooms REST API, Text Sanitizer & Baseline Message History Endpoint

**Files:**
- Create: `server/src/lib/sanitize.ts`
- Create: `server/src/services/roomService.ts`, `server/src/services/messageService.ts`
- Create: `server/src/controllers/roomController.ts`, `server/src/controllers/messageController.ts`
- Create: `server/src/routes/roomRoutes.ts`
- Modify: `server/src/routes/index.ts`
- Test: `server/tests/rooms.test.ts`

**Interfaces:**
- Consumes: `Room`, `Message`, `requireAuth`, `validateBody`, `AppError`, `seedDatabase`
- Produces:
  - `sanitizeText(raw: string, opts: { allowNewlines: boolean }): string` (strips `[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]`, collapses `> 3` consecutive newlines to `\n\n\n` when `allowNewlines`, replaces newlines with space when `!allowNewlines`, trims)
  - `roomService`: `listRooms(onlineCounts?: Record<string, number>): Promise<RoomDTO[]>`, `createRoom(input: { name: string; description?: string }, userId: string): Promise<RoomDTO>`, `findRoomOrThrow(roomId: string): Promise<RoomDTO>`, `slugifyRoomName(name: string): string`
  - `messageService`: `toMessageDTO(doc): MessageDTO`, `getRoomMessages(roomId: string, opts: { limit: number; beforeCursor?: string; afterCursor?: string }): Promise<{ messages: MessageDTO[]; hasMore: boolean; nextCursor: string | null }>` (baseline `limit=30` in Task 4; cursor query logic extended in Task 9)

- [ ] **Step 1: Write the failing test in `server/tests/rooms.test.ts`**
```typescript
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { Room } from '../src/models/Room';
import { seedDatabase } from '../src/services/seedService';

describe('Task 4: Rooms REST API & baseline history', () => {
  const app = createApp();
  let token: string;

  beforeEach(async () => {
    await seedDatabase();
    const res = await request(app).post('/api/auth/demo').send({ account: 'alex' });
    token = res.body.token;
  });

  it('keeps #general, #random, #engineering pinned regardless of lastMessageAt', async () => {
    await Room.updateOne({ slug: 'engineering' }, { $set: { lastMessageAt: new Date(Date.now() + 60_000) } });
    const res = await request(app).get('/api/rooms').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.rooms.slice(0, 3).map((r: { slug: string }) => r.slug)).toEqual(['general', 'random', 'engineering']);
  });

  it('creates a public room with slug, rejects duplicate slug with 409, and rejects control-char-only names [Review Focus #1]', async () => {
    const ok = await request(app).post('/api/rooms').set('Authorization', `Bearer ${token}`).send({ name: 'Design Critique', description: 'UI feedback' });
    expect(ok.status).toBe(201);
    expect(ok.body.room).toMatchObject({ slug: 'design-critique', isDefault: false, onlineCount: 0 });

    const dup = await request(app).post('/api/rooms').set('Authorization', `Bearer ${token}`).send({ name: 'design-critique' });
    expect(dup.status).toBe(409);

    const blank = await request(app).post('/api/rooms').set('Authorization', `Bearer ${token}`).send({ name: '\u0000\u0007   \t' });
    expect(blank.status).toBe(400);
    expect(blank.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns seeded messages ascending and rejects malformed roomId with 400 [Review Focus #2]', async () => {
    const roomsRes = await request(app).get('/api/rooms').set('Authorization', `Bearer ${token}`);
    const generalId = roomsRes.body.rooms[0].id;
    const msgs = await request(app).get(`/api/rooms/${generalId}/messages`).set('Authorization', `Bearer ${token}`);
    expect(msgs.status).toBe(200);
    expect(msgs.body.messages).toHaveLength(1);
    expect(msgs.body.messages[0]).toMatchObject({ roomId: generalId, sender: { username: expect.any(String) } });
    expect(msgs.body.hasMore).toBe(false);
    expect(msgs.body.nextCursor).toBeNull();

    const badId = await request(app).get('/api/rooms/not-an-object-id/messages').set('Authorization', `Bearer ${token}`);
    expect(badId.status).toBe(400);
    expect(badId.body.error.code).toBe('VALIDATION_ERROR');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --prefix server test -- tests/rooms.test.ts`
  Expected: FAIL (`404` on `/api/rooms`).

- [ ] **Step 3: Implement `sanitize.ts`, `roomService.ts`, `messageService.ts`, `roomController.ts`, `messageController.ts`, and `roomRoutes.ts`**
  - `roomService.listRooms`: queries `Room.find().sort({ sortOrder: 1, lastMessageAt: -1, createdAt: 1 }).lean()`, injects `onlineCount` from passed map (default `0`).
  - `roomService.createRoom`: runs `sanitizeText(name, { allowNewlines: false })`, verifies 2–32 chars, slugifies via `.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')` (rejects empty slug with `400`), catches `11000` as `409 CONFLICT`.
  - `messageService.getRoomMessages`: validates `Types.ObjectId.isValid(roomId)` (`400` if invalid) and room existence (`404` if missing), queries newest `limit + 1` sorted `{ createdAt: -1, _id: -1 }` with `.lean()`, reverses to ascending order, computes `hasMore` and `nextCursor = hasMore ? messages[0].cursor : null` where `cursor = "${createdAt.toISOString()}|${_id.toString()}"`.

- [ ] **Step 4: Run server test suite**
  Run: `npm --prefix server test`
  Expected: PASS (all tests including `rooms.test.ts`).

- [ ] **Step 5: Commit**
  ```bash
  git add server/src/ server/tests/rooms.test.ts
  git commit -m "feat(server): add rooms rest api, text sanitizer, and baseline message history endpoint"
  ```

---

### Task 5: Client Chat Store (Room Switch Race Guards), Sidebar, Create Room Modal & Read-Only Chat Shell

**Files:**
- Create: `client/src/lib/formatters.ts`
- Create: `client/src/stores/useChatStore.ts`
- Create: `client/src/components/layout/Sidebar.tsx`
- Create: `client/src/components/rooms/RoomItem.tsx`, `client/src/components/rooms/CreateRoomModal.tsx`
- Create: `client/src/components/chat/ChatHeader.tsx`, `client/src/components/chat/MessageList.tsx`, `client/src/components/chat/MessageBubble.tsx`
- Modify: `client/src/pages/ChatPage.tsx`
- Test: `client/src/stores/useChatStore.rooms.test.ts`

**Interfaces:**
- Consumes: `apiFetch`, `useAuthStore`, `RoomDTO`, `MessageDTO`, `ClientMessage`
- Produces:
  - `useChatStore` baseline actions: `fetchRooms()`, `createRoom({ name, description? })`, `switchRoom(roomId)`, `appendRoom(room)`, `reset()`
  - `formatMessageTime(iso: string): string`, `formatDateDivider(iso: string, now?: Date): string`, `shouldGroupWithPrevious(prev: ClientMessage | undefined, curr: ClientMessage): boolean` (same `sender.id` and `<= 3 min` gap)

- [ ] **Step 1: Write the failing test in `client/src/stores/useChatStore.rooms.test.ts`**
```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatStore } from './useChatStore';

describe('Task 5: useChatStore room selection & switch race guard', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
    vi.restoreAllMocks();
  });

  it('auto-selects slug "general" even if not first element, and ignores stale out-of-order history responses', async () => {
    let resolveRoomA!: (v: unknown) => void;
    const fetchMock = vi.fn((url: string) => {
      if (url.endsWith('/api/rooms')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            rooms: [
              { id: 'r2', name: 'Random', slug: 'random', description: '', isDefault: true, onlineCount: 0, lastMessageAt: null, createdAt: '2026-12-07T00:00:00.000Z' },
              { id: 'r1', name: 'General', slug: 'general', description: '', isDefault: true, onlineCount: 0, lastMessageAt: null, createdAt: '2026-12-07T00:00:00.000Z' },
            ],
          }),
        });
      }
      if (url.includes('/r1/messages')) {
        return new Promise((r) => { resolveRoomA = r; });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          messages: [{ id: 'm-b', roomId: 'r2', clientMessageId: 'c-b', sender: { id: 'u1', username: 'Alex', avatarColor: '#0D9488' }, content: 'In B', createdAt: '2026-12-07T01:00:00.000Z', cursor: '2026-12-07T01:00:00.000Z|m-b' }],
          hasMore: false,
          nextCursor: null,
        }),
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const pRooms = useChatStore.getState().fetchRooms();
    await new Promise((r) => setTimeout(r, 0));
    expect(useChatStore.getState().activeRoomId).toBe('r1');

    await useChatStore.getState().switchRoom('r2');
    resolveRoomA({
      ok: true,
      json: async () => ({
        messages: [{ id: 'm-a', roomId: 'r1', clientMessageId: 'c-a', sender: { id: 'u1', username: 'Alex', avatarColor: '#0D9488' }, content: 'Stale A', createdAt: '2026-12-07T00:01:00.000Z', cursor: '2026-12-07T00:01:00.000Z|m-a' }],
        hasMore: false,
        nextCursor: null,
      }),
    });
    await pRooms;

    expect(useChatStore.getState().activeRoomId).toBe('r2');
    expect(useChatStore.getState().messagesByRoom['r2'].items.map((m) => m.id)).toEqual(['m-b']);
    expect(useChatStore.getState().messagesByRoom['r1']?.initialized).toBeFalsy();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --prefix client test -- src/stores/useChatStore.rooms.test.ts`
  Expected: FAIL (cannot resolve `./useChatStore`).

- [ ] **Step 3: Implement `useChatStore.ts`, `formatters.ts`, and dark-mode two-pane UI shell**
  - `useChatStore.ts`: holds module-scoped `activeFetchController: AbortController | null`; `switchRoom(roomId)` increments `roomSwitchSeq`, aborts previous fetch, checks `seq === get().roomSwitchSeq && get().activeRoomId === roomId` before committing history; `fetchRooms()` auto-selects `rooms.find((r) => r.slug === 'general') ?? rooms[0]`; `createRoom` appends deduped by `id` and calls `switchRoom(room.id)`.
  - `Sidebar.tsx` (`260px` desktop), `RoomItem.tsx` (`3px` `#2DD4BF` active indicator), `CreateRoomModal.tsx` (live `#slug` preview, inline `409`/`400` errors), `ChatHeader.tsx`, `MessageList.tsx` (date dividers, loading skeletons, empty-room state), `MessageBubble.tsx` (`#0D6B63` own right-aligned, `#1A2234` others left-aligned, 3-minute sender grouping, `whitespace-pre-wrap break-words`, zero `dangerouslySetInnerHTML`), and `ChatPage.tsx` (`h-dvh overflow-hidden flex`).

- [ ] **Step 4: Run client tests & typecheck**
  Run: `npm --prefix client test`
  Expected: PASS (all client tests).
  Run: `npm --prefix client run typecheck`
  Expected: Exit code 0.

- [ ] **Step 5: Commit (End of Sprint 2 Vertical Slice)**
  ```bash
  git add client/src/
  git commit -m "feat(client): build dark-mode chat shell, room creation modal, and race-safe room switching"
  ```

---

## Sprint 3 — Wed Dec 9, 2026 (3 Hours): Authenticated Socket.io, Room Isolation & Idempotent Real-Time Messaging

### Task 6: Socket.io Server Factory, Handshake JWT Auth & Single-Room `room:join` / `room:leave` + `room:created`

**Files:**
- Create: `server/src/sockets/socketAuth.ts`, `server/src/sockets/handlers.ts`, `server/src/sockets/index.ts`
- Modify: `server/src/app.ts` (store optional `io` getter on app locals), `server/src/controllers/roomController.ts` (emit `room:created` on `POST /api/rooms`), `server/src/server.ts` (attach Socket.io + call `cleanup()` on `SIGTERM`/`SIGINT`)
- Test: `server/tests/socket-auth-rooms.test.ts`

**Interfaces:**
- Consumes: `authService.verifyToken`, `User`, `roomService.findRoomOrThrow`, `env`, `createApp`
- Produces:
  - `createSocketServer(httpServer: HttpServer, opts?: { typingTtlMs?: number; enableRateLimit?: boolean }): { io: TypedServer; cleanup: () => void }` (Task 10 adds `presenceStore` and Task 11 adds `typingStore` to the return object)
  - `socketAuthMiddleware`: binds `socket.data.user = { id, username, avatarColor }` and `socket.data.currentRoomId = null`; rejects missing token (`AUTH_REQUIRED`), expired (`AUTH_EXPIRED`), tampered or deleted user (`AUTH_INVALID`)
  - Handlers for `room:join` (atomic leave previous `currentRoomId` + join new room + ack `{ ok: true, roomId, onlineUsers: [], typingUsers: [] }`) and `room:leave`

- [ ] **Step 1: Write the failing test in `server/tests/socket-auth-rooms.test.ts`**
```typescript
import http from 'node:http';
import request from 'supertest';
import { io as createClient, Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { User } from '../src/models/User';
import { seedDatabase } from '../src/services/seedService';
import { createSocketServer } from '../src/sockets';

describe('Task 6: Socket handshake auth, single-room enforcement & room:created', () => {
  let httpServer: http.Server;
  let baseUrl: string;
  let cleanup: () => void;
  let sockets: Socket[] = [];

  beforeEach(async () => {
    await seedDatabase();
    const app = createApp();
    httpServer = http.createServer(app);
    const sock = createSocketServer(httpServer);
    app.set('io', sock.io);
    cleanup = sock.cleanup;
    await new Promise<void>((r) => httpServer.listen(0, r));
    const addr = httpServer.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    sockets.forEach((s) => s.disconnect());
    sockets = [];
    cleanup();
    await new Promise<void>((r) => httpServer.close(() => r()));
  });

  it('rejects missing, invalid, and deleted-user tokens [Review Focus #3]', async () => {
    const waitErr = (token?: string) => new Promise<string>((resolve) => {
      const s = createClient(baseUrl, { auth: token ? { token } : {}, reconnection: false, transports: ['websocket'] });
      sockets.push(s);
      s.on('connect_error', (err) => resolve(err.message));
    });
    expect(await waitErr()).toBe('AUTH_REQUIRED');
    expect(await waitErr('bad.jwt.token')).toBe('AUTH_INVALID');

    const reg = await request(httpServer).post('/api/auth/register').send({ username: 'Ghost', email: 'ghost@t.com', password: 'Password123' });
    await User.deleteOne({ _id: reg.body.user.id });
    expect(await waitErr(reg.body.token)).toBe('AUTH_INVALID');
  });

  it('broadcasts room:created to authenticated sockets and validates room:join', async () => {
    const login = await request(httpServer).post('/api/auth/demo').send({ account: 'alex' });
    const s = createClient(baseUrl, { auth: { token: login.body.token }, reconnection: false, transports: ['websocket'] });
    sockets.push(s);
    await new Promise<void>((r) => s.on('connect', () => r()));

    const createdPromise = new Promise<{ room: { slug: string } }>((r) => s.once('room:created', r));
    await request(httpServer).post('/api/rooms').set('Authorization', `Bearer ${login.body.token}`).send({ name: 'Backend' });
    const created = await createdPromise;
    expect(created.room.slug).toBe('backend');

    const badJoin = await s.emitWithAck('room:join', { roomId: '000000000000000000000000' });
    expect(badJoin).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --prefix server test -- tests/socket-auth-rooms.test.ts`
  Expected: FAIL (cannot resolve `../src/sockets`).

- [ ] **Step 3: Implement `socketAuth.ts`, `handlers.ts`, `sockets/index.ts`, and wire `room:created`**
  - `sockets/index.ts`: configures Socket.io `cors` from `env.CLIENT_ORIGINS`, `maxHttpBufferSize: 16 * 1024`, `pingInterval: 25000`, `pingTimeout: 20000`, attaches `socketAuthMiddleware`, returns `{ io, cleanup }` where `cleanup()` closes `io`.
  - `handlers.ts`: `room:join` validates `roomId` exists via `roomService.findRoomOrThrow`, atomically leaves `socket.data.currentRoomId` if different, joins `roomId`, sets `socket.data.currentRoomId = roomId`, returns `{ ok: true, roomId, onlineUsers: [], typingUsers: [] }`.

- [ ] **Step 4: Run server test suite**
  Run: `npm --prefix server test`
  Expected: PASS (zero open handles).

- [ ] **Step 5: Commit**
  ```bash
  git add server/src/ server/tests/socket-auth-rooms.test.ts
  git commit -m "feat(server): add authenticated socket.io server, single-room join/leave, and room:created broadcast"
  ```

---

### Task 7: Idempotent Real-Time `message:send` (`E11000` Dedupe) & Room-Scoped Broadcast

**Files:**
- Modify: `server/src/services/messageService.ts` (add `createMessage`)
- Modify: `server/src/sockets/handlers.ts` (add `message:send`)
- Test: `server/tests/realtime-messaging.test.ts`

**Interfaces:**
- Consumes: `Message`, `Room`, `sanitizeText`, `createSocketServer`
- Produces:
  - `messageService.createMessage(input: { roomId: string; sender: { id: string; username: string; avatarColor: string }; content: string; clientMessageId: string }): Promise<{ message: MessageDTO; isDuplicate: boolean }>`

- [ ] **Step 1: Write the failing test in `server/tests/realtime-messaging.test.ts`**
```typescript
describe('Task 7: Real-time message:send, room isolation & E11000 idempotency', () => {
  it('delivers message:new strictly within room, rejects control-char-only text, and deduplicates E11000 retries [Review Focus #1]', async () => {
    const receivedByMaya: unknown[] = [];
    mayaSocket.on('message:new', (evt) => receivedByMaya.push(evt));

    await alexSocket.emitWithAck('room:join', { roomId: generalId });
    await mayaSocket.emitWithAck('room:join', { roomId: generalId });

    const first = await alexSocket.emitWithAck('message:send', { roomId: generalId, content: 'Hello team', clientMessageId: 'cid-1' });
    expect(first).toMatchObject({ ok: true, message: { roomId: generalId, clientMessageId: 'cid-1', content: 'Hello team', sender: { username: 'Alex' } } });

    const retry = await alexSocket.emitWithAck('message:send', { roomId: generalId, content: 'Hello team', clientMessageId: 'cid-1' });
    expect(retry.ok).toBe(true);
    expect(retry.message.id).toBe(first.message.id);
    expect(await Message.countDocuments({ roomId: generalId, clientMessageId: 'cid-1' })).toBe(1);
    await new Promise((r) => setTimeout(r, 80));
    expect(receivedByMaya).toHaveLength(1);

    const blank = await alexSocket.emitWithAck('message:send', { roomId: generalId, content: '\u0000\u0007   \n', clientMessageId: 'cid-blank' });
    expect(blank).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });

    await mayaSocket.emitWithAck('room:join', { roomId: randomId });
    await alexSocket.emitWithAck('message:send', { roomId: generalId, content: 'Only general', clientMessageId: 'cid-2' });
    await new Promise((r) => setTimeout(r, 120));
    expect(receivedByMaya).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --prefix server test -- tests/realtime-messaging.test.ts`
  Expected: FAIL (`message:send` unhandled / ack times out).

- [ ] **Step 3: Implement `messageService.createMessage` and `message:send` handler**
  - `messageService.createMessage`: runs `sanitizeText(content, { allowNewlines: true })`, validates length `1..2000` and `clientMessageId` `1..64` (`VALIDATION_ERROR` if invalid); calls `Message.create(...)`. On error code `11000`, queries `Message.findOne({ roomId, clientMessageId }).lean()` and returns `{ message: toMessageDTO(existing), isDuplicate: true }`. On fresh insert, updates `Room.updateOne({ _id: roomId }, { $set: { lastMessageAt: doc.createdAt } })` and returns `{ message: toMessageDTO(doc), isDuplicate: false }`.
  - `handlers.ts` (`message:send`): verifies `socket.data.currentRoomId === payload.roomId` (otherwise `ack({ ok: false, error: { code: 'NOT_IN_ROOM', message: 'Join room before sending' } })`), calls `createMessage`, emits `io.to(roomId).emit('message:new', { message })` **only when `!isDuplicate`**, invokes `ack({ ok: true, message })`.

- [ ] **Step 4: Run server test suite**
  Run: `npm --prefix server test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add server/src/ server/tests/realtime-messaging.test.ts
  git commit -m "feat(server): add idempotent message:send handler with E11000 deduplication"
  ```

---

### Task 8: Client Socket Service (Auto `room:join` on `connect`), Optimistic Messaging, Offline Short-Circuit & `MessageComposer`

**Files:**
- Create: `client/src/stores/useSocketStore.ts`, `client/src/lib/socketService.ts`, `client/src/components/chat/MessageComposer.tsx`
- Modify: `client/src/stores/useChatStore.ts`, `client/src/components/chat/MessageBubble.tsx`, `client/src/pages/ChatPage.tsx`, `client/src/stores/useAuthStore.ts` (disconnect socket + reset chat store on `logout`)
- Test: `client/src/stores/useChatStore.messaging.test.ts`

**Interfaces:**
- Consumes: `useAuthStore`, `ClientMessage`, Socket.io contract from PRD Section 3.6
- Produces:
  - `useSocketStore`: `{ status, hasConnectedOnce, lastDisconnectReason, setStatus }`
  - `socketService`: `{ connect(token), disconnect(), isConnected(), joinRoom(roomId, onAck), leaveRoom(roomId), sendMessage(payload, onAck), emitTypingStart(roomId), emitTypingStop(roomId) }` (auto-emits `room:join` on **every** `connect` event if `useChatStore.getState().activeRoomId` is set, fixing initial boot race & restart Retry!)
  - `useChatStore` messaging actions: `sendMessage(content)`, `retryMessage(roomId, clientMessageId)`, `dismissFailedMessage(roomId, clientMessageId)`, `receiveMessage(message)`, `reconcileAck(roomId, clientMessageId, res)`

- [ ] **Step 1: Write the failing test in `client/src/stores/useChatStore.messaging.test.ts`**
```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from './useAuthStore';
import { useChatStore } from './useChatStore';
import { socketService } from '../lib/socketService';

describe('Task 8: Optimistic messaging, dedupe, offline short-circuit & late-retry ordering', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
    useAuthStore.setState({ user: { id: 'u1', username: 'Alex', email: 'a@t.com', avatarColor: '#0D9488', isDemo: true }, token: 't', status: 'authenticated', authBanner: null });
    useChatStore.setState({ activeRoomId: 'r1', messagesByRoom: { r1: { items: [], oldestCursor: null, newestCursor: null, hasMoreOlder: false, loadingInitial: false, loadingOlder: false, initialized: true } } });
    vi.restoreAllMocks();
  });

  it('short-circuits directly to failed when offline without calling socketService.sendMessage', () => {
    vi.spyOn(socketService, 'isConnected').mockReturnValue(false);
    const sendSpy = vi.spyOn(socketService, 'sendMessage');
    useChatStore.getState().sendMessage('Offline hello');
    expect(sendSpy).not.toHaveBeenCalled();
    expect(useChatStore.getState().messagesByRoom['r1'].items[0]).toMatchObject({ content: 'Offline hello', status: 'failed' });
  });

  it('deduplicates when message:new arrives before ack and sorts late-retried message into canonical (createdAt, id) order', () => {
    vi.spyOn(socketService, 'isConnected').mockReturnValue(true);
    let capturedCid = '';
    vi.spyOn(socketService, 'sendMessage').mockImplementation((p) => { capturedCid = p.clientMessageId; });

    useChatStore.getState().sendMessage('First attempt');
    useChatStore.getState().reconcileAck('r1', capturedCid, { ok: false, error: { code: 'TIMEOUT', message: 'Timeout' } });
    useChatStore.getState().receiveMessage({ id: 'm1', roomId: 'r1', clientMessageId: 'other-1', sender: { id: 'u2', username: 'Maya', avatarColor: '#2563EB' }, content: 'Intervening', createdAt: '2026-12-09T10:00:01.000Z', cursor: '2026-12-09T10:00:01.000Z|m1' });

    const canonical = { id: 'm2', roomId: 'r1', clientMessageId: capturedCid, sender: { id: 'u1', username: 'Alex', avatarColor: '#0D9488' }, content: 'First attempt', createdAt: '2026-12-09T10:00:05.000Z', cursor: '2026-12-09T10:00:05.000Z|m2' };
    useChatStore.getState().receiveMessage(canonical);
    useChatStore.getState().reconcileAck('r1', capturedCid, { ok: true, message: canonical });

    const items = useChatStore.getState().messagesByRoom['r1'].items;
    expect(items.map((m) => m.id)).toEqual(['m1', 'm2']);
    expect(useChatStore.getState().messagesByRoom['r1'].newestCursor).toBe(canonical.cursor);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --prefix client test -- src/stores/useChatStore.messaging.test.ts`
  Expected: FAIL (missing `socketService` / `sendMessage`).

- [ ] **Step 3: Implement `useSocketStore`, `socketService`, `MessageComposer`, and optimistic reconciliation**
  - Canonical bucket merge helper in `useChatStore.ts`: keeps persisted (`status === 'sent'`) messages deduplicated by `id`/`clientMessageId`, sorted ascending by `(createdAt, id)` and capped at **300** (trimming oldest while setting `hasMoreOlder = true`), followed by local `sending`/`failed` items; derives `oldestCursor` and `newestCursor` strictly from persisted items (`persisted[0]?.cursor ?? null`, `persisted[persisted.length - 1]?.cursor ?? null`).
  - `socketService.ts`: connects with `auth: { token }`, `reconnectionDelay: 1000`, `reconnectionDelayMax: 10000`, `reconnectionAttempts: Infinity`; on **every** `connect` emits `room:join` for `activeRoomId`; binds `message:new` & `room:created`; `sendMessage` uses `10_000ms` ack timeout; never uses Socket.io's `sendBuffer` when disconnected.
  - `MessageComposer.tsx`: auto-growing textarea (1–4 rows), `Enter` sends, `Shift+Enter` newline, char counter visible `>= 1600`, red & disables Send `> 2000` or blank (stays enabled when disconnected so offline short-circuit + Retry works).
  - `MessageBubble.tsx`: renders `Clock` (`sending`), `Check` (`sent`), `AlertCircle` + `Retry` / `Dismiss` (`failed`).

- [ ] **Step 4: Run client tests & typecheck**
  Run: `npm --prefix client test`
  Expected: PASS.
  Run: `npm --prefix client run typecheck`
  Expected: Exit code 0.

- [ ] **Step 5: Commit (End of Sprint 3 Vertical Slice)**
  ```bash
  git add client/src/
  git commit -m "feat(client): wire authenticated socket.io client, auto room join, and idempotent optimistic messaging"
  ```

---

## Sprint 4 — Thu Dec 10, 2026 (3 Hours): Composite-Cursor Pagination, Scroll Preservation & Multi-Tab Presence

### Task 9: Composite-Cursor `beforeCursor` / `afterCursor` Pagination & Client Scroll-Anchor Preservation

**Files:**
- Modify: `server/src/services/messageService.ts`, `server/src/controllers/messageController.ts`
- Modify: `client/src/stores/useChatStore.ts`, `client/src/components/chat/MessageList.tsx`
- Test: `server/tests/pagination.test.ts`, `client/src/stores/useChatStore.sync.test.ts`

**Interfaces:**
- Consumes: `Message`, `Room`, `useChatStore`
- Produces:
  - `parseCompositeCursor(cursor: string): { createdAt: Date; id: Types.ObjectId }` (throws `400 VALIDATION_ERROR` on malformed format)
  - Full `GET /api/rooms/:roomId/messages` supporting `limit` (`1..100`, default `30`), mutually exclusive `beforeCursor` or `afterCursor`, with `nextCursor` rules locked in PRD Section 3.5
  - `useChatStore.loadOlderMessages(roomId)` & `useChatStore.syncMissedMessages(roomId)` (reused by both reconnect and room re-entry)

- [ ] **Step 1: Write failing server & client tests (`server/tests/pagination.test.ts` and `client/src/stores/useChatStore.sync.test.ts`)**
```typescript
// server/tests/pagination.test.ts
describe('Task 9: Composite-cursor pagination & same-millisecond tie-breaking', () => {
  it('pages 35 messages across identical-ms boundary with zero overlap/skips and enforces cursor validation [Review Focus #2, #4]', async () => {
    // Seed 35 messages in #general where msgs 4, 5, 6 share identical createdAt = new Date('2026-12-10T10:00:05.000Z')
    const p1 = await request(app).get(`/api/rooms/${generalId}/messages?limit=30`).set('Authorization', `Bearer ${token}`);
    expect(p1.status).toBe(200);
    expect(p1.body.messages).toHaveLength(30);
    expect(p1.body.hasMore).toBe(true);
    expect(p1.body.nextCursor).toBe(p1.body.messages[0].cursor);

    const p2 = await request(app).get(`/api/rooms/${generalId}/messages?limit=30&beforeCursor=${encodeURIComponent(p1.body.nextCursor)}`).set('Authorization', `Bearer ${token}`);
    expect(p2.body.messages).toHaveLength(5);
    expect(p2.body.hasMore).toBe(false);
    expect(p2.body.nextCursor).toBeNull();
    expect(new Set([...p2.body.messages, ...p1.body.messages].map((m: { id: string }) => m.id)).size).toBe(35);

    const after = await request(app).get(`/api/rooms/${generalId}/messages?limit=5&afterCursor=${encodeURIComponent(p2.body.messages[0].cursor)}`).set('Authorization', `Bearer ${token}`);
    expect(after.body.messages).toHaveLength(5);
    expect(after.body.hasMore).toBe(true);
    expect(after.body.nextCursor).toBe(after.body.messages[4].cursor);

    expect((await request(app).get(`/api/rooms/${generalId}/messages?beforeCursor=garbage`).set('Authorization', `Bearer ${token}`)).status).toBe(400);
    expect((await request(app).get(`/api/rooms/${generalId}/messages?beforeCursor=${encodeURIComponent(p1.body.nextCursor)}&afterCursor=${encodeURIComponent(p1.body.nextCursor)}`).set('Authorization', `Bearer ${token}`)).status).toBe(400);
  });
});
```
```typescript
// client/src/stores/useChatStore.sync.test.ts
describe('Task 9: loadOlderMessages & syncMissedMessages', () => {
  it('prepends older pages without altering newestCursor and preserves failed bubbles across >100 reset', async () => {
    // 1. Mock beforeCursor response -> loadOlderMessages('r1') updates oldestCursor and keeps newestCursor unchanged
    // 2. Seed local failed bubble 'cid-fail' in r1; mock afterCursor returning hasMore: true followed by fresh limit=30 response
    // 3. await useChatStore.getState().syncMissedMessages('r1')
    expect(useChatStore.getState().messagesByRoom['r1'].items.some((m) => m.clientMessageId === 'cid-fail' && m.status === 'failed')).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**
  Run: `npm --prefix server test -- tests/pagination.test.ts`
  Run: `npm --prefix client test -- src/stores/useChatStore.sync.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement composite-cursor Mongo queries and client scroll-anchor preservation**
  - Server cursor query (`server/src/services/messageService.ts`):
    - Reject if both `beforeCursor` and `afterCursor` are set (`400 VALIDATION_ERROR`).
    - `beforeCursor`: `{ roomId, $or: [{ createdAt: { $lt: ts } }, { createdAt: ts, _id: { $lt: oid } }] }`, sort `{ createdAt: -1, _id: -1 }`, limit `limit + 1`, slice & reverse ascending, `nextCursor = hasMore ? messages[0].cursor : null`.
    - `afterCursor`: `{ roomId, $or: [{ createdAt: { $gt: ts } }, { createdAt: ts, _id: { $gt: oid } }] }`, sort `{ createdAt: 1, _id: 1 }`, limit `limit + 1`, slice ascending, `nextCursor = hasMore ? messages[messages.length - 1].cursor : null`.
  - Client `MessageList.tsx`: records `prevScrollHeight` + `prevScrollTop` before `loadOlderMessages`, restores `scrollTop = el.scrollHeight - prevScrollHeight + prevScrollTop` in `useLayoutEffect`; auto-scrolls on new message only if `scrollHeight - scrollTop - clientHeight <= 120` (or sender is self), otherwise displays `"New messages ↓"` floating pill.

- [ ] **Step 4: Run server & client test suites**
  Run: `npm --prefix server test`
  Run: `npm --prefix client test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add server/ client/
  git commit -m "feat: add composite-cursor pagination, afterCursor backfill, and scroll-anchor preservation"
  ```

---

### Task 10: Multi-Tab Deduplicated Room Presence (`presenceStore`) & Live Presence UI

**Files:**
- Create: `server/src/sockets/presenceStore.ts`, `client/src/components/chat/PresencePopover.tsx`
- Modify: `server/src/sockets/handlers.ts`, `server/src/sockets/index.ts`, `server/src/controllers/roomController.ts`
- Modify: `client/src/stores/useChatStore.ts`, `client/src/lib/socketService.ts`, `client/src/components/chat/ChatHeader.tsx`, `client/src/components/rooms/RoomItem.tsx`
- Test: `server/tests/presence.test.ts`

**Interfaces:**
- Consumes: `PresenceUser`, `createSocketServer`, `roomService.listRooms`
- Produces:
  - `PresenceStore` class (`join(roomId, user, socketId)`, `leave(roomId, userId, socketId)`, `getRoomUsers(roomId)`, `getRoomCount(roomId)`, `getAllCounts()`, `clear()`)
  - Live `presence:room_users` (`io.to(roomId)`) and `room:presence_count` (`io.emit`) wired into `useChatStore` (`setRoomPresence`, `setRoomOnlineCount`)

- [ ] **Step 1: Write the failing test in `server/tests/presence.test.ts`**
```typescript
describe('Task 10: Multi-tab deduplicated presence & live room counts', () => {
  it('deduplicates multiple sockets per user and updates REST onlineCount + global room:presence_count', async () => {
    const j1 = await alexTab1.emitWithAck('room:join', { roomId: generalId });
    const j2 = await alexTab2.emitWithAck('room:join', { roomId: generalId });
    expect(j1.onlineUsers).toHaveLength(1);
    expect(j2.onlineUsers).toHaveLength(1);

    const countEvt = new Promise<{ roomId: string; count: number }>((r) => alexTab1.once('room:presence_count', r));
    await mayaTab.emitWithAck('room:join', { roomId: generalId });
    expect(await countEvt).toEqual({ roomId: generalId, count: 2 });

    alexTab1.disconnect();
    await new Promise((r) => setTimeout(r, 80));
    const roomsRes = await request(httpServer).get('/api/rooms').set('Authorization', `Bearer ${mayaToken}`);
    expect(roomsRes.body.rooms.find((r: { id: string }) => r.id === generalId).onlineCount).toBe(2);

    const dropEvt = new Promise<{ roomId: string; users: unknown[]; count: number }>((r) => mayaTab.once('presence:room_users', r));
    alexTab2.disconnect();
    expect(await dropEvt).toMatchObject({ roomId: generalId, count: 1 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --prefix server test -- tests/presence.test.ts`
  Expected: FAIL (`onlineUsers` empty / count `0`).

- [ ] **Step 3: Implement `presenceStore.ts`, integrate into handlers & `GET /api/rooms`, and build `PresencePopover.tsx`**
  - `presenceStore.ts`: `Map<roomId, Map<userId, { user: PresenceUser; sockets: Set<string> }>>`; transitions `0 -> 1` and `1 -> 0` determine when to broadcast `presence:room_users` + `room:presence_count`. Pass `presenceStore` instance from `createSocketServer` to `app.set('presenceStore', ...)` so `roomController.listRooms` injects live counts.
  - `PresencePopover.tsx`: anchored right below `"● N online"` pill in `ChatHeader`, lists avatar initials + username (`"(you)"` for self), closes on outside click or `Escape`.
  - `RoomItem.tsx`: renders `onlineCountByRoom[room.id]` badge when `> 0`.

- [ ] **Step 4: Run server & client tests + typechecks**
  Run: `npm --prefix server test`
  Run: `npm --prefix client test`
  Run: `npm --prefix client run typecheck`
  Expected: PASS / exit code 0.

- [ ] **Step 5: Commit (End of Sprint 4 Vertical Slice)**
  ```bash
  git add server/ client/
  git commit -m "feat: add multi-tab deduplicated room presence and live sidebar online counts"
  ```

---

## Sprint 5 — Fri Dec 11, 2026 (3 Hours): Typing Indicators, Reconnect Backfill & Join-Failure Hardening

### Task 11: Authoritative Server `typingStore` (4s TTL + Per-Socket Cleanup) & Isolated `TypingIndicator`

**Files:**
- Create: `server/src/sockets/typingStore.ts`, `client/src/components/chat/TypingIndicator.tsx`
- Modify: `server/src/sockets/handlers.ts`, `server/src/sockets/index.ts`
- Modify: `client/src/lib/formatters.ts`, `client/src/lib/socketService.ts`, `client/src/stores/useChatStore.ts`, `client/src/components/chat/MessageComposer.tsx`, `client/src/pages/ChatPage.tsx`
- Test: `server/tests/typing.test.ts`, `client/src/lib/formatters.test.ts`

**Interfaces:**
- Consumes: `TypingUser`, `handlers.ts`, `useChatStore`
- Produces:
  - `TypingStore(ttlMs = 4000)`: `startTyping(roomId, userId, username, socketId, onExpire)`, `stopTyping(roomId, userId)`, `clearSocket(roomId, userId, socketId)`, `getTypingUsers(roomId)`, `clearAll()`
  - `formatTypingBanner(typingUsers: TypingUser[], currentUserId: string): string` (0 → `""`, 1 → `"Maya is typing..."`, 2 → `"Alex and Maya are typing..."`, 3 → `"Alex, Maya, and 1 other are typing..."`, 4+ → `"Alex, Maya, and N others are typing..."`)

- [ ] **Step 1: Write failing tests (`server/tests/typing.test.ts` and `client/src/lib/formatters.test.ts`)**
```typescript
// server/tests/typing.test.ts (createSocketServer(httpServer, { typingTtlMs: 250 }))
describe('Task 11: Authoritative typingStore TTL, isolation & multi-tab close', () => {
  it('expires stale typers at TTL, clears on message:send, and clears immediately when typing tab closes while second tab stays online [Review Focus #5]', async () => {
    const startEvt = new Promise<{ typingUsers: { username: string }[] }>((r) => mayaSocket.once('typing:update', r));
    alexTab1.emit('typing:start', { roomId: generalId });
    expect((await startEvt).typingUsers.map((u) => u.username)).toEqual(['Alex']);

    const ttlEvt = new Promise<{ typingUsers: unknown[] }>((r) => mayaSocket.once('typing:update', r));
    expect((await ttlEvt).typingUsers).toEqual([]);

    alexTab1.emit('typing:start', { roomId: generalId });
    await new Promise((r) => mayaSocket.once('typing:update', r));
    const tabCloseEvt = new Promise<{ typingUsers: unknown[] }>((r) => mayaSocket.once('typing:update', r));
    alexTab1.disconnect(); // alexTab2 still connected in #general
    expect((await tabCloseEvt).typingUsers).toEqual([]);
    expect(presenceStore.getRoomCount(generalId)).toBe(2);
  });
});
```
```typescript
// client/src/lib/formatters.test.ts
describe('formatTypingBanner', () => {
  it('excludes self and formats 0, 1, 2, 3, and 5 typers cleanly', () => {
    expect(formatTypingBanner([{ id: 'me', username: 'Alex' }], 'me')).toBe('');
    expect(formatTypingBanner([{ id: 'u2', username: 'Maya' }], 'me')).toBe('Maya is typing...');
    expect(formatTypingBanner([{ id: 'u2', username: 'Maya' }, { id: 'u3', username: 'Sam' }], 'me')).toBe('Maya and Sam are typing...');
    expect(formatTypingBanner([{ id: 'u2', username: 'Maya' }, { id: 'u3', username: 'Sam' }, { id: 'u4', username: 'Jo' }], 'me')).toBe('Maya, Sam, and 1 other are typing...');
    expect(formatTypingBanner([{ id: 'u2', username: 'Maya' }, { id: 'u3', username: 'Sam' }, { id: 'u4', username: 'Jo' }, { id: 'u5', username: 'Kai' }], 'me')).toBe('Maya, Sam, and 2 others are typing...');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**
  Run: `npm --prefix server test -- tests/typing.test.ts`
  Run: `npm --prefix client test -- src/lib/formatters.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `typingStore.ts`, wire handlers, and build isolated `TypingIndicator.tsx`**
  - `typingStore.ts`: tracks `{ username, socketId, timer }`; `clearSocket(roomId, userId, socketId)` clears the entry immediately if `entry.socketId === socketId` (used on `room:leave` & `disconnect`), while `stopTyping(roomId, userId)` clears unconditionally (used on `typing:stop`, `message:send`, and room switch). `cleanup()` calls `typingStore.clearAll()`.
  - `TypingIndicator.tsx`: subscribes *only* to `useChatStore((s) => s.typingByRoom[activeRoomId])` inside fixed `h-6 px-4` container (`aria-live="polite" aria-atomic="true"`), never triggering `MessageList` re-renders.
  - `MessageComposer.tsx`: throttles `typing:start` at `1500ms`, debounces `typing:stop` at `2000ms` idle, emits `typing:stop` immediately on submit / empty input / blur / unmount / room switch.

- [ ] **Step 4: Run server & client test suites**
  Run: `npm --prefix server test`
  Run: `npm --prefix client test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add server/ client/
  git commit -m "feat: add server-authoritative typing indicators with 4s ttl and isolated client bar"
  ```

---

### Task 12: Reconnect Sync (`ConnectionBanner`), `AUTH_EXPIRED` Halt, Room Re-Entry Backfill & `room:join` Failure Recovery

**Files:**
- Create: `client/src/components/layout/ConnectionBanner.tsx`
- Modify: `client/src/lib/socketService.ts`, `client/src/stores/useChatStore.ts`, `client/src/pages/ChatPage.tsx`
- Test: `client/src/stores/useChatStore.reconnect.test.ts`

**Interfaces:**
- Consumes: `useSocketStore`, `useAuthStore.logout`, `useChatStore.syncMissedMessages`, `socketService`
- Produces:
  - Reconnect orchestration: on `connect` when `hasConnectedOnce === true`, calls `fetchRooms({ preserveActive: true })` + `syncMissedMessages(activeRoomId)`; on `connect_error` with `AUTH_EXPIRED`/`AUTH_INVALID`, immediately disconnects socket and calls `useAuthStore.getState().logout('Session expired. Please sign in again.')`
  - Unified `switchRoom` re-entry (calls `syncMissedMessages` when `bucket.initialized === true`) + `room:join` ack failure recovery (`RATE_LIMITED` → single `1000ms` retry guarded by `roomSwitchSeq`; `NOT_FOUND` → prune room & switch to `#general`)

- [ ] **Step 1: Write the failing test in `client/src/stores/useChatStore.reconnect.test.ts`**
```typescript
describe('Task 12: Room re-entry backfill, room:join failure recovery & AUTH_EXPIRED halt', () => {
  it('uses afterCursor on initialized room re-entry, retries RATE_LIMITED join once after 1000ms, and falls back to #general on NOT_FOUND', async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ messages: [], hasMore: false, nextCursor: null }),
    } as Response);
    const joinSpy = vi.spyOn(socketService, 'joinRoom')
      .mockImplementationOnce((_rid, cb) => cb({ ok: false, error: { code: 'RATE_LIMITED', message: 'Slow down' } }))
      .mockImplementationOnce((rid, cb) => cb({ ok: true, roomId: rid, onlineUsers: [], typingUsers: [] }));

    await useChatStore.getState().switchRoom('r-initialized');
    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('afterCursor='), expect.anything());
    expect(joinSpy).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(joinSpy).toHaveBeenCalledTimes(2);

    vi.spyOn(socketService, 'joinRoom').mockImplementationOnce((_rid, cb) => cb({ ok: false, error: { code: 'NOT_FOUND', message: 'Missing' } }));
    await useChatStore.getState().switchRoom('r-deleted');
    expect(useChatStore.getState().activeRoomId).toBe('r-general');
    vi.useRealTimers();
  });

  it('halts reconnect and logs out with session-expired banner on AUTH_EXPIRED', () => {
    const disconnectSpy = vi.spyOn(socketService, 'disconnect');
    const logoutSpy = vi.spyOn(useAuthStore.getState(), 'logout');
    socketService.handleConnectError(new Error('AUTH_EXPIRED'));
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(logoutSpy).toHaveBeenCalledWith('Session expired. Please sign in again.');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --prefix client test -- src/stores/useChatStore.reconnect.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `ConnectionBanner.tsx` and wire reconnect, re-entry, and join-failure recovery**
  - `ConnectionBanner.tsx`: renders `role="status"` banner for (a) cold-start `> 3s` wake-up, (b) `reconnecting` / `disconnected` amber bar, (c) `2s` green `"Back online"` flash after reconnect sync finishes.
  - `useChatStore.ts` + `socketService.ts`: wire re-entry `syncMissedMessages`, `room:join` error recovery, and `AUTH_EXPIRED` hard-stop.

- [ ] **Step 4: Run client tests & typecheck**
  Run: `npm --prefix client test`
  Expected: PASS.
  Run: `npm --prefix client run typecheck`
  Expected: Exit code 0.

- [ ] **Step 5: Commit (End of Sprint 5 Vertical Slice)**
  ```bash
  git add client/src/
  git commit -m "feat(client): add reconnect missed-message sync, connection banner, and room-join recovery"
  ```

---

## Sprint 6 — Sat Dec 12, 2026 (3 Hours): Security Hardening, Rate Limiting, Mobile Drawer & Accessibility

### Task 13: REST & Socket Sliding-Window Rate Limiters, Helmet CSP & Strict CORS Guard

**Files:**
- Create: `server/src/middleware/rateLimiter.ts`, `server/src/sockets/socketRateLimiter.ts`
- Modify: `server/src/app.ts` (`trust proxy`, Helmet CSP, global API rate limiter), `server/src/routes/{authRoutes,roomRoutes}.ts`, `server/src/sockets/{handlers,index}.ts`
- Test: `server/tests/security-ratelimit.test.ts`

**Interfaces:**
- Consumes: `env`, `createApp`, `createSocketServer`
- Produces:
  - Express limiters (`authLimiter`: 15/15m, `demoLimiter`: 30/15m, `createRoomLimiter`: 5/10m keyed by `req.user?.id ?? req.ip`, `apiLimiter`: 120/1m) — skippable only via explicit test config flag when non-rate-limit suites run bursts
  - `SocketRateLimiter` class (sliding-window timestamp array per `key`: `consume(key, maxRequests, windowMs, now?)`, `reset()`, `stopCleanup()`, 5-min `.unref()` sweep pruning buckets idle `> 10 min`) enforcing `message:send` `5/5000ms`, `typing:start` `2/1000ms`, `room:join` `20/10000ms`

- [ ] **Step 1: Write the failing test in `server/tests/security-ratelimit.test.ts`**
```typescript
describe('Task 13: Sliding-window rate limits, Helmet CSP, CORS & XSS literal storage', () => {
  it('enforces 5/5s message limit, 20/10s join limit, Helmet headers, prod wildcard CORS rejection & literal XSS storage', async () => {
    const results = [];
    for (let i = 0; i < 7; i++) {
      results.push(await alexSocket.emitWithAck('message:send', { roomId: generalId, content: `msg ${i}`, clientMessageId: `burst-${i}` }));
    }
    expect(results.slice(0, 5).every((r) => r.ok)).toBe(true);
    expect(results[5]).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' } });
    expect(results[6]).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' } });

    for (let i = 0; i < 20; i++) {
      const r = await mayaSocket.emitWithAck('room:join', { roomId: i % 2 === 0 ? generalId : randomId });
      expect(r.ok).toBe(true);
    }
    expect(await mayaSocket.emitWithAck('room:join', { roomId: generalId })).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' } });

    const health = await request(app).get('/api/health');
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['content-security-policy']).toContain("default-src 'none'");
    expect(() => parseEnv({ NODE_ENV: 'production', PORT: '5000', MONGODB_URI: 'mongodb://x', JWT_SECRET: 'a'.repeat(32), CLIENT_ORIGIN: '*' })).toThrow();

    const xss = await mayaSocket.emitWithAck('message:send', { roomId: generalId, content: '<img src=x onerror=alert(1)>', clientMessageId: 'xss-1' });
    expect(xss.ok).toBe(true);
    expect(xss.message.content).toBe('<img src=x onerror=alert(1)>');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --prefix server test -- tests/security-ratelimit.test.ts`
  Expected: FAIL (`6th`/`7th` messages not rate-limited).

- [ ] **Step 3: Implement `rateLimiter.ts` & `socketRateLimiter.ts` and harden `app.ts` / `handlers.ts`**
  - `socketRateLimiter.ts`: sliding window filters `timestamps.filter((t) => now - t < windowMs)`; if `length >= maxRequests`, returns `false`; otherwise appends `now` and returns `true`. Wired into `handlers.ts` and cleaned up by `cleanup()`.
  - `app.ts`: sets `app.set('trust proxy', 1)` when `NODE_ENV === 'production'`, configures `helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"] } } })`, attaches REST rate limiters returning canonical `429 RATE_LIMITED` envelope.

- [ ] **Step 4: Run full server test suite**
  Run: `npm --prefix server test`
  Expected: PASS (all server suites green, zero open handles).

- [ ] **Step 5: Commit**
  ```bash
  git add server/src/ server/tests/security-ratelimit.test.ts
  git commit -m "feat(server): add sliding-window socket and rest rate limiters, helmet csp, and cors guards"
  ```

---

### Task 14: Mobile Slide-Over Drawer (`<768px`), Focus Management & WCAG AA Accessibility Polish

**Files:**
- Create: `client/src/components/layout/MobileDrawer.tsx`
- Modify: `client/src/components/chat/ChatHeader.tsx`, `client/src/components/chat/MessageList.tsx`, `client/src/components/chat/MessageComposer.tsx`, `client/src/components/rooms/CreateRoomModal.tsx`, `client/src/pages/ChatPage.tsx`
- Test: `client/src/components/a11y.test.tsx`

**Interfaces:**
- Consumes: `Sidebar`, `CreateRoomModal`, `MessageList`, `TypingIndicator`
- Produces:
  - `MobileDrawer({ isOpen: boolean; onClose: () => void; triggerRef: RefObject<HTMLButtonElement>; children: ReactNode })` (`role="dialog" aria-modal="true"`, `w-[280px] max-w-[85vw]`, backdrop click & `Escape` dismiss, returns focus to `triggerRef` on close)

- [ ] **Step 1: Write the failing test in `client/src/components/a11y.test.tsx`**
```typescript
describe('Task 14: MobileDrawer, CreateRoomModal, MessageList XSS & ARIA live regions', () => {
  it('supports Escape close + focus return on MobileDrawer, escapes XSS in MessageList, and exposes ARIA landmarks', async () => {
    const user = userEvent.setup();
    render(<DrawerHarness />); // trigger button + MobileDrawer
    const trigger = screen.getByRole('button', { name: /open channels menu/i });
    await user.click(trigger);
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();

    const { container } = render(<MessageListWithXssPayload />); // renders '<img src=x onerror=alert(1)>'
    expect(screen.getByRole('log')).toHaveAttribute('aria-live', 'polite');
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --prefix client test -- src/components/a11y.test.tsx`
  Expected: FAIL (cannot resolve `MobileDrawer`).

- [ ] **Step 3: Implement `MobileDrawer.tsx` and polish semantic landmarks, focus rings, and touch targets**
  - Add `<aside aria-label="Chat rooms">`, `<main>`, `<header>`, `<form>` landmarks, `focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2` across interactive controls, `44×44px` minimum mobile button hit areas, and auto-close drawer on room select.

- [ ] **Step 4: Run full client test suite & production build**
  Run: `npm --prefix client test`
  Run: `npm --prefix client run build`
  Expected: PASS / exit code 0.

- [ ] **Step 5: Commit (End of Sprint 6 Vertical Slice)**
  ```bash
  git add client/src/
  git commit -m "feat(client): add accessible mobile drawer, focus management, and wcag aa polish"
  ```

---

## Sprint 7 — Sun Dec 13, 2026 (3 Hours): Full CI Regression, Production Deployment & Live Multi-Tab QA

### Task 15: Deployment Config (`vercel.json`), Full Regression Verification, Production Deploy & Portfolio `README.md`

**Files:**
- Create: `client/vercel.json`, `README.md`
- Verify: All `server/` and `client/` builds, typechecks, and Vitest suites

**Interfaces:**
- Consumes: All tasks 1–14, PRD Sections 7.2–7.4
- Produces: Live deployed Vercel + Render + MongoDB Atlas M0 production URL passing every Section 7.4 QA gate, plus portfolio `README.md`.

- [ ] **Step 1: Add `client/vercel.json` SPA rewrite and run full local CI gate**
  Create `client/vercel.json` with `{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }`.
  Run: `npm --prefix server run typecheck`
  Run: `npm --prefix server run build`
  Run: `npm --prefix server test`
  Run: `npm --prefix client run typecheck`
  Run: `npm --prefix client run build`
  Run: `npm --prefix client test`
  Expected: Every command exits with code `0`; zero open handles; zero Atlas dependency.

- [ ] **Step 2: Provision & deploy production infrastructure (PRD Section 7.3)**
  1. MongoDB Atlas M0: create cluster in Render-adjacent region, create `readWrite` DB user scoped strictly to `pulsechat`, allow egress, copy SRV URI.
  2. Render Web Service: Root Directory `server`, Build `npm ci && npm run build`, Start `npm start`, Health Check `/api/health`, set env vars from PRD Section 7.2; verify `GET https://<api>.onrender.com/api/health` returns `200 { status: "ok", db: "connected" }`.
  3. Vercel: Root Directory `client`, Preset `Vite`, Build `npm run build`, Output `dist`, set `VITE_API_URL`, `VITE_SOCKET_URL`, `VITE_ENABLE_DEMO_LOGIN=true`.
  4. Update Render `CLIENT_ORIGIN` to exact Vercel production URL (no trailing slash) and redeploy.

- [ ] **Step 3: Execute live Pre-Launch QA Checklist (PRD Section 7.4)**
  Verify all 11 checkboxes against the live Vercel production URL:
  - Two normal browser tabs side-by-side: Demo Alex (Tab 1) + Demo Maya (Tab 2) via `sessionStorage` → live messaging, reload persistence, zero cross-tab token bleed.
  - Room creation (`room:created`), strict room isolation, typing indicators (2s idle, submit, room switch, abrupt tab close), multi-tab same-user presence deduplication, cursor pagination scroll anchor, DevTools Offline/Online backfill, 10-click rapid room switch, XSS literal text check, 7-message burst rate limit, `375×812` mobile drawer & keyboard walkthrough, and 0 console errors / React warnings.

- [ ] **Step 4: Write portfolio `README.md` and final commit**
  Document live demo URL, 60-second two-tab Demo Alex/Maya instructions, architecture summary, edge cases engineered, environment variables, and local dev/test commands.
  ```bash
  git add client/vercel.json README.md
  git commit -m "chore: add vercel spa rewrite and portfolio readme for production launch"
  ```
