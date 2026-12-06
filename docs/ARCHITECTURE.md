# PulseChat — Technical System Architecture

**Document Role:** Authoritative runtime topology, module boundary, data lifecycle, concurrency invariant, and failure-recovery blueprint for **PulseChat**.  
**Companion Sources:** `docs/PRD.md` (product & contract spec), `docs/superpowers/plans/2026-12-05-real-time-chat-app.md` (15-task TDD plan), and `AGENTS.md` (engineering guardrails).

---

## 1. System Context and Runtime Topology

PulseChat runs as a decoupled two-tier web application backed by MongoDB Atlas M0: a static React SPA served from Vercel and a single-instance Node.js 20+ server on Render hosting both the Express 4 REST API and the Socket.io 4 WebSocket server on one HTTP listener.

```text
+-------------------------------------------------------------------------------+
|  Browser (Normal Multi-Tab Session — No Incognito Required)                   |
|                                                                               |
|   +-----------------------------------+   +---------------------------------+ |
|   | Tab 1 (e.g., Demo Alex)           |   | Tab 2 (e.g., Demo Maya or Alex) | |
|   | sessionStorage['pulsechat_token'] |   | sessionStorage['pulsechat_token']|
|   | React SPA + Zustand + socket.io   |   | React SPA + Zustand + socket.io | |
|   +-----------------+-----------------+   +----------------+----------------+ |
+---------------------|--------------------------------------|------------------+
                      | Static HTML/JS/CSS (HTTPS)           |
                      v                                      v
           +----------------------------------------------------+
           |  Vercel Edge CDN (Static React 18 + Vite SPA)      |
           |  Root: client/ | Output: client/dist               |
           |  client/vercel.json -> /(.*) rewrites /index.html  |
           +----------------------------------------------------+
                      |                                      |
      HTTPS REST JSON | (Authorization: Bearer <jwt>)        | WSS / Polling (socket.auth.token)
      (16kb JSON cap) |                                      | (16kb maxHttpBufferSize)
                      v                                      v
+-------------------------------------------------------------------------------+
|  Render Web Service — Single Node.js 20+ Instance (Root: server/)             |
|  app.set('trust proxy', 1) in prod | Shared CLIENT_ORIGIN CORS Allowlist      |
|                                                                               |
|  +------------------------------+     +-------------------------------------+ |
|  | Express 4 HTTP App           |     | Socket.io 4 Server                  | |
|  | helmet CSP | cors | rateLimit|     | socketAuthMiddleware (HS256 + DB)   | |
|  | /api/health, /api/auth/*,    |     | room:join/leave, message:send,      | |
|  | /api/rooms, .../messages     |     | typing:start/stop, disconnect       | |
|  +--------------+---------------+     +------------------+------------------+ |
|                 |                                        |                    |
|                 |       Shared Service Layer             |   In-Memory State  |
|                 +-------------------+--------------------+   (Process-Local)  |
|                                     v                        +--------------+ |
|                     +-------------------------------+        | PresenceStore| |
|                     | authService | roomService     | <----> | TypingStore  | |
|                     | messageService | seedService  |        | RateLimiter  | |
|                     +---------------+---------------+        +--------------+ |
|                                     | Mongoose 8 (TLS SRV, .lean() reads)     |
+-------------------------------------|-----------------------------------------+
                                      v
                 +-----------------------------------------+
                 |  MongoDB Atlas M0 (pulsechat DB)        |
                 |  Collections: users | rooms | messages  |
                 |  Role: readWrite scoped to pulsechat    |
                 +-----------------------------------------+
```

### Protocol & Boundary Delineation
- **HTTPS REST (`VITE_API_URL`):** Owns stateless authentication (`POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/demo`, `GET /api/auth/me`), liveness (`GET /api/health`), room directory & creation (`GET /api/rooms`, `POST /api/rooms`), and paginated/backfill message reads (`GET /api/rooms/:roomId/messages`). Carries `Authorization: Bearer <token>` and enforces `express.json({ limit: '16kb' })`.
- **Persistent Socket.io (`VITE_SOCKET_URL`):** Owns low-latency bidirectional room mutations and push fan-out (`room:join`, `room:leave`, `message:send`, `typing:start`, `typing:stop` → `message:new`, `presence:room_users`, `room:presence_count`, `typing:update`, `room:created`, `error:event`). Authenticates at handshake via `socket.auth = { token }`, uses `transports: ['websocket', 'polling']`, `maxHttpBufferSize: 16 * 1024`, `pingInterval: 25000`, `pingTimeout: 20000`, and exponential client backoff (`reconnectionDelay: 1000`, `reconnectionDelayMax: 10000`, `reconnectionAttempts: Infinity`).
- **CORS Allowlist Enforcement:** `server/src/config/env.ts` parses `CLIENT_ORIGIN` as a comma-separated allowlist (`CLIENT_ORIGINS: string[]`) and fails fast on startup if `NODE_ENV === 'production'` and `*` is present. The exact same origin list, methods (`GET`, `POST`, `OPTIONS`), and headers (`Content-Type`, `Authorization`) guard both Express and Socket.io.
- **Why Single-Instance Topology Fits:** A single Render Node.js process guarantees that all WebSocket connections share one heap, allowing `PresenceStore`, `TypingStore`, and `SocketRateLimiter` to operate with sub-millisecond `O(1)` in-memory maps and deterministic timer cleanup without introducing Redis Pub/Sub infrastructure during the 21-hour build.

---

## 2. Technology Stack and Architectural Trade-Offs

### Frozen Stack
| Layer | Approved Technologies | Explicit Exclusions |
| :--- | :--- | :--- |
| **Root Dev** | `concurrently` | No npm workspaces or shared build package |
| **Backend (`server/`)** | Node.js 20+, TypeScript 5+ (`strict: true`), `express` (v4), `socket.io` (v4), `mongoose` (v8), `zod`, `bcryptjs` (cost 12), `jsonwebtoken` (`HS256`), `helmet`, `cors`, `express-rate-limit`, `tsx`, `@types/*` | No native `bcrypt`, Prisma, or Redis adapter |
| **Frontend (`client/`)** | `react` (18), `react-dom` (18), `vite`, `@vitejs/plugin-react`, `typescript` (`strict: true`), `tailwindcss`, `zustand`, `socket.io-client`, `lucide-react`, `react-router-dom`, `@types/*` | No MUI, Chakra, AntD, shadcn, Axios, Redux, or TanStack Query |
| **Testing** | `vitest`, `supertest`, `socket.io-client`, `mongodb-memory-server`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom` | Never target Atlas/dev MongoDB URIs |

### Key Architectural Trade-Offs
- **Self-Contained `client/` & `server/` Packages (No npm Workspaces):** Deploying `client/` to Vercel (Root Directory `client`) and `server/` to Render (Root Directory `server`) eliminates cross-directory workspace hoisting and bundler resolution failures. Wire contract safety is preserved by strict TypeScript mirroring between `server/src/types/contracts.ts` and `client/src/types/contracts.ts`.
- **Zustand + Singleton `socketService.ts` Over React Context / TanStack Query:** Socket.io listeners live outside React's render tree. Calling `useChatStore.getState()` inside `socketService.ts` removes stale-closure hazards entirely and avoids Context provider cascade re-renders on high-frequency typing events. Skipping TanStack Query avoids fighting dual cache ownership between infinite REST queries and live WebSocket appends/optimistic reconciliation.
- **`sessionStorage` (`pulsechat_token`) Over `localStorage` or Cross-Site Cookies:** Free-tier Vercel (`*.vercel.app`) and Render (`*.onrender.com`) are cross-site origins where `HttpOnly SameSite=None` cookies routinely fail under Safari ITP without a shared apex domain. Unlike `localStorage`, `sessionStorage` isolates tokens per browser tab—enabling side-by-side multi-account sessions (Demo `Alex` in Tab 1 + Demo `Maya` in Tab 2 without Incognito) and clearing credentials automatically when a tab closes.
- **Pure Tailwind CSS Over External UI Kits:** Zero style-override fights, deterministic WCAG AA dark-mode custom properties in `client/src/index.css`, minimal bundle size, and direct semantic HTML/ARIA control.
- **MongoDB Composite Keyset Cursors Over `.skip()` Offset Pagination:** Offset pagination degrades linearly and skips or duplicates rows whenever live messages arrive during upward scroll. Composite `${createdAt}|${id}` cursors execute in `O(log n)` against `{ roomId: 1, createdAt: -1, _id: -1 }` and power both backward history (`beforeCursor`) and forward reconnect backfill (`afterCursor`).

---

## 3. Backend Module Architecture and Dependency Boundaries

### Directory Hierarchy (`server/src/`)
```text
server/src/
├── server.ts                 # Process entrypoint: connectDB -> seedDatabase -> listen -> SIGTERM/SIGINT
├── app.ts                    # Pure Express factory createApp(opts?: { enableRateLimit?: boolean })
├── config/
│   ├── env.ts                # Zod fail-fast parseEnv()
│   └── db.ts                 # Mongoose connect/disconnect lifecycle
├── lib/
│   ├── AppError.ts           # Typed domain error (statusCode, code, message, details?)
│   └── sanitize.ts           # Plain-text control-char stripper & newline normalizer
├── types/
│   ├── contracts.ts          # Canonical wire DTOs & Socket typed event interfaces
│   └── express.d.ts          # Express Request.user augmentation
├── models/
│   ├── User.ts               # users collection schema & unique indexes
│   ├── Room.ts               # rooms collection schema, sortOrder & slug indexes
│   └── Message.ts            # messages collection schema, cursor & E11000 idempotency indexes
├── middleware/
│   ├── auth.ts               # requireAuth (Bearer HS256 + .lean() user existence check)
│   ├── validate.ts           # validateBody(schema), validateQuery(schema)
│   ├── rateLimiter.ts        # express-rate-limit profiles (auth, demo, createRoom, api)
│   └── errorHandler.ts       # Maps AppError / Zod / CastError / E11000 -> canonical envelope
├── services/
│   ├── seedService.ts        # Idempotent startup seeding (Alex, Maya, 3 pinned rooms, 3 welcome msgs)
│   ├── authService.ts        # Register, login, demoLogin, JWT sign/verify, UserDTO mapper
│   ├── roomService.ts        # Sorted room listing, slugify, room creation, findRoomOrThrow
│   └── messageService.ts     # Idempotent createMessage (E11000), composite-cursor getRoomMessages
├── controllers/
│   ├── healthController.ts   # GET /api/health
│   ├── authController.ts     # /api/auth/*
│   ├── roomController.ts     # GET/POST /api/rooms (+ room:created emit via app.get('io'))
│   └── messageController.ts  # GET /api/rooms/:roomId/messages
├── routes/
│   ├── index.ts              # Mounts /health, /auth, /rooms
│   ├── authRoutes.ts
│   └── roomRoutes.ts
└── sockets/
    ├── index.ts              # Pure createSocketServer(httpServer, opts?) -> { io, presenceStore, typingStore, cleanup }
    ├── socketAuth.ts         # Handshake JWT verifier + DB existence lookup
    ├── presenceStore.ts      # Map<roomId, Map<userId, { user, sockets: Set<string> }>>
    ├── typingStore.ts        # Map<roomId, Map<userId, { username, socketId, timer }>> (4000ms TTL)
    ├── socketRateLimiter.ts  # Sliding-window timestamp limiter per userId + periodic sweep
    └── handlers.ts           # room:join, room:leave, message:send, typing:start, typing:stop, disconnect
```

### Unidirectional Layering & Shared Service Core
```text
HTTP Request  --> routes/ --> middleware/ --> controllers/ --+
                                                             |--> services/ --> models/ --> MongoDB
Socket Event  --> sockets/socketAuth --> sockets/handlers ---+        ^
                                              |                       |
                                              +--> lib/sanitize + lib/AppError
```
- **Controllers are transport-thin:** They extract validated params/body/query, call a service, and write HTTP status + JSON. **Zero Mongoose queries** appear in controllers.
- **Shared Service Single Source of Truth:** Both REST (`roomController`, `messageController`) and Socket.io (`handlers.ts`) call `roomService`, `messageService`, `sanitizeText`, and `AppError`, guaranteeing identical validation, sanitization, `Room.lastMessageAt` updates, and DTO serialization across transports.
- **Cross-Transport Bridges via `app.set`:** `server.ts` (and integration test harnesses) bind `app.set('io', sock.io)` and `app.set('presenceStore', sock.presenceStore)`. `roomController` reads `app.get('io')` to broadcast `room:created` on `POST /api/rooms` and reads `presenceStore.getAllCounts()` to inject live `onlineCount` into `GET /api/rooms`.
- **Factory Decoupling (`createApp` & `createSocketServer`):** Neither factory calls `httpServer.listen()` or `mongoose.connect()`. `server.ts` owns process boot and `SIGTERM`/`SIGINT` wiring, letting Vitest integration suites bind ephemeral `httpServer.listen(0)` cleanly in isolation.

### In-Memory Runtime Stores: Memory Bounds & Teardown
| Store | Internal Structure | Memory Bound & Eviction | Deterministic Teardown (`cleanup()`) |
| :--- | :--- | :--- | :--- |
| **`PresenceStore`** | `Map<roomId, Map<userId, { user: PresenceUser; sockets: Set<string> }>>` | Deletes `userId` when `sockets.size === 0`; deletes empty `roomId` map on last departure. | `presenceStore.clear()` |
| **`TypingStore`** | `Map<roomId, Map<userId, { username: string; socketId: string; timer: NodeJS.Timeout }>>` | Hard `4000ms` TTL auto-evicts every entry; deleted immediately on `stopTyping`, `clearSocket`, `message:send`, room switch, or `disconnect`. | `typingStore.clearAll()` clears every active `NodeJS.Timeout` so zero handles leak. |
| **`SocketRateLimiter`** | `Map<string, number[]>` keyed by `${action}:${userId}` | Filters timestamps older than `windowMs` on every `consume()`; `5 min` `.unref()` sweep prunes buckets idle `> 10 min`. | `socketRateLimiter.stopCleanup()` clears the sweep `setInterval`. |

---

## 4. Frontend Module Architecture and State Topology

### Directory Hierarchy (`client/src/`)
```text
client/src/
├── main.tsx & App.tsx              # Router (/login, /register, /chat) + Auth hydration gate
├── index.css                       # Tailwind directives + locked WCAG AA dark-mode tokens
├── types/contracts.ts              # Mirrored server DTOs + ClientMessage + Socket contracts
├── lib/
│   ├── api.ts                      # Native fetch wrapper (Bearer from sessionStorage, AbortSignal, >3s cold-start hook)
│   ├── socketService.ts            # Singleton Socket.io controller (never in React state/Context)
│   └── formatters.ts               # formatMessageTime, formatDateDivider, shouldGroupWithPrevious, formatTypingBanner
├── stores/
│   ├── useAuthStore.ts             # Identity, token lifecycle, sessionStorage['pulsechat_token']
│   ├── useSocketStore.ts           # Connection state machine + cold-start notice trigger
│   └── useChatStore.ts             # Rooms, activeRoomId, roomSwitchSeq, message buckets, presence, typing
├── pages/
│   ├── LoginPage.tsx               # Email/password + one-click Demo Alex / Maya buttons
│   ├── RegisterPage.tsx            # Account registration with inline validation
│   └── ChatPage.tsx                # Authenticated responsive chat workspace shell
└── components/
    ├── layout/   { Sidebar.tsx, MobileDrawer.tsx, ConnectionBanner.tsx }
    ├── rooms/    { RoomItem.tsx, CreateRoomModal.tsx }
    └── chat/     { ChatHeader.tsx, PresencePopover.tsx, MessageList.tsx, MessageBubble.tsx, TypingIndicator.tsx, MessageComposer.tsx }
```

### Zustand State Ownership & Render Isolation
```text
+--------------------+     getState()      +-----------------------+
| socketService.ts   | ------------------> | useSocketStore        |
| (Singleton Socket) |                     | status, hasConnected  |
|                    | ------------------> | useChatStore          |
|  on('message:new') |                     | rooms, activeRoomId,  |
|  on('typing:upd')  |                     | roomSwitchSeq,        |
|  on('presence:*')  |                     | messagesByRoom[id],   |
|  on('connect_err') | ------------------> | presenceByRoom[id],   |
+--------------------+                     | onlineCountByRoom[id],|
                                           | typingByRoom[id]      |
                                           +-----------+-----------+
                                                       | Granular Selectors
          +----------------------+---------------------+---------------------+
          v                      v                     v                     v
   Sidebar / RoomItem      ChatHeader /          MessageList          TypingIndicator
   (rooms, activeRoomId,   PresencePopover       (messagesByRoom[id]) (typingByRoom[id] ONLY)
    onlineCountByRoom)     (presenceByRoom[id])   NEVER re-renders     Fixed h-6 (24px) bar
                                                  on typing events
```
- **`useAuthStore`:** Owns `user`, `token`, `status` (`idle | hydrating | authenticated | unauthenticated`), `authBanner`, and auth mutations (`hydrate`, `login`, `register`, `demoLogin`, `logout`). On `logout(reasonBanner?)`, it emits `room:leave` if active, calls `socketService.disconnect()`, removes `pulsechat_token` from `sessionStorage`, and resets `useChatStore`.
- **`useSocketStore`:** Owns `status` (`disconnected | connecting | connected | reconnecting`), `hasConnectedOnce`, and `lastDisconnectReason`.
- **`useChatStore`:** Owns normalized per-room maps (`messagesByRoom`, `presenceByRoom`, `onlineCountByRoom`, `typingByRoom`) plus `rooms`, `roomsLoading`, `activeRoomId`, and monotonic `roomSwitchSeq`. Module-scoped `activeFetchController: AbortController | null` aborts superseded history fetches.
- **300-Message Memory Cap & Cursor Invariant:** Every `RoomMessageBucket` partitions items into deduplicated persisted messages (`status === 'sent'`, sorted ascending by `(createdAt, id)` and capped at **300** by trimming oldest while setting `hasMoreOlder = true`) followed by local `sending`/`failed` items in local submission order. `oldestCursor` and `newestCursor` are derived exclusively from the persisted slice (`persisted[0]?.cursor ?? null`, `persisted[persisted.length - 1]?.cursor ?? null`).
- **Dark-Mode Responsive & Accessible UI Topology:**
  - Locked tokens (`#0B0F17` canvas, `#111827` sidebar, `#1A2234` surface, `#232E45` hover, `#263147` border, `#F8FAFC` primary, `#94A3B8` secondary, `#8B9BB4` muted, `#0D6B63` own bubble/CTA with `#FFFFFF` text / `#0F766E` hover / `#CCFBF1` meta, `#2DD4BF` bright accent & `focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2`, `#22C55E` online, `#F59E0B` warn, `#F87171` error).
  - Desktop (`>= 768px`): `h-dvh overflow-hidden flex` with fixed `260px` `<aside aria-label="Chat rooms">` and `flex-1 min-w-0` `<main>` containing `56px` `<header>`, `MessageList` (`role="log" aria-live="polite" aria-relevant="additions"`), fixed-height `h-6` (`24px`) `TypingIndicator` (`aria-live="polite" aria-atomic="true"`), and `<form>` `MessageComposer`.
  - Mobile (`< 768px`, verified at `375×812` with zero horizontal overflow): single-column chat view with `44×44px` trigger opening `MobileDrawer` (`role="dialog" aria-modal="true"`, `w-[280px] max-w-[85vw]`, backdrop/Escape/room-select close, focus return to trigger). `CreateRoomModal` enforces the same dialog/Escape/focus-return contract.

---

## 5. Data Model, Indexing Strategy, and Wire Contract Boundary

### MongoDB Collections & Exact Indexes
| Collection | Core Fields & Constraints | Indexes | Purpose |
| :--- | :--- | :--- | :--- |
| **`users`** (`User`) | `username` (`3–24`, `/^[a-zA-Z0-9_-]+$/`), `usernameLower`, `email` (lowercase), `passwordHash` (`select: false`, `bcryptjs` cost 12), `avatarColor` (8 WCAG-verified hexes), `isDemo`, timestamps | `{ email: 1 }` (`unique`)<br>`{ usernameLower: 1 }` (`unique`) | Case-insensitive uniqueness without collation query quirks; `O(log n)` login lookup |
| **`rooms`** (`Room`) | `name` (`2–32`), `slug` (`/^[a-z0-9]+(?:-[a-z0-9]+)*$/`), `description` (`0–160`), `createdBy` (`ObjectId`), `isDefault`, `sortOrder` (`default: 100`), `lastMessageAt`, timestamps | `{ slug: 1 }` (`unique`)<br>`{ sortOrder: 1, lastMessageAt: -1, createdAt: 1 }` | Unique channel slugs; index-order room directory with zero in-memory sort |
| **`messages`** (`Message`) | `roomId` (`ObjectId`), `senderId` (`ObjectId`), `senderSnapshot: { username, avatarColor }`, `content` (`1–2000`), `clientMessageId` (`1–64`, required), `createdAt` (immutable) | `{ roomId: 1, createdAt: -1, _id: -1 }`<br>`{ roomId: 1, clientMessageId: 1 }` (`unique`) | `O(log n)` backward/forward composite cursor scans + DB-enforced retry idempotency |

### Key Persistence Mechanics
- **Denormalized `senderSnapshot`:** Embedding `{ username, avatarColor }` alongside relational `senderId` eliminates `.populate('senderId')` join queries on every hot `message:new` broadcast and 30-message history read. Read paths (`listRooms`, `getRoomMessages`, `requireAuth`, `socketAuth`) strictly append `.lean()`.
- **Pinned Default Room `sortOrder`:** `seedService.ts` assigns `#general` (`sortOrder: 1`), `#random` (`2`), and `#engineering` (`3`) with deterministic welcome message IDs (`"seed-general-1"`, `"seed-random-1"`, `"seed-engineering-1"`). User-created rooms default to `sortOrder: 100`. Because the compound index leads with `sortOrder: 1`, message traffic updates `lastMessageAt` to sort user rooms among themselves without ever displacing the 3 pinned defaults.
- **Composite Cursor Encoding & Tie-Breaking:**
  - Format: `cursor = "${createdAt.toISOString()}|${_id.toString()}"` (parsed by `parseCompositeCursor`; invalid format or dual `beforeCursor`+`afterCursor` fails with `400 VALIDATION_ERROR`).
  - `beforeCursor` predicate: `{ roomId, $or: [{ createdAt: { $lt: ts } }, { createdAt: ts, _id: { $lt: oid } }] }` sorted `{ createdAt: -1, _id: -1 }`, fetched `limit + 1`, reversed ascending. `nextCursor = hasMore ? messages[0].cursor : null`.
  - `afterCursor` predicate: `{ roomId, $or: [{ createdAt: { $gt: ts } }, { createdAt: ts, _id: { $gt: oid } }] }` sorted `{ createdAt: 1, _id: 1 }`, fetched `limit + 1`. `nextCursor = hasMore ? messages[messages.length - 1].cursor : null`.

### Strict Persistence-to-Wire Contract Boundary
- **Private to MongoDB (Never Serialized):** `_id`, `senderId`, `senderSnapshot`, `usernameLower`, `sortOrder`, `passwordHash`.
- **Canonical Wire DTOs (`server/src/types/contracts.ts` ↔ `client/src/types/contracts.ts`):**
  - `UserDTO`: `{ id, username, email, avatarColor, isDemo }`
  - `RoomDTO`: `{ id, name, slug, description, isDefault, onlineCount, lastMessageAt, createdAt }`
  - `MessageDTO`: `{ id, roomId, clientMessageId, sender: { id, username, avatarColor }, content, createdAt, cursor }`
  - `PresenceUser`: `{ id, username, avatarColor }`
  - `TypingUser`: `{ id, username }`
- **Client-Only Extension (`client/src/types/contracts.ts`):** `ClientMessage extends MessageDTO` adds `status: 'sending' | 'sent' | 'failed'` and `errorMessage?: string` (optimistic drafts temporarily use `id: 'temp_' + clientMessageId` and `cursor: ''`).
- **Canonical Error Envelopes:** REST 4xx/5xx responses return `{ error: { code, message, details? } }` across `VALIDATION_ERROR`, `AUTH_REQUIRED`, `AUTH_INVALID`, `AUTH_EXPIRED`, `CONFLICT`, `NOT_FOUND`, `RATE_LIMITED`, and `INTERNAL_ERROR`. Socket failure acks return `{ ok: false, error: { code, message } }` (adding `NOT_IN_ROOM` for unjoined room sends and client-side `TIMEOUT` at `10_000ms`).

---

## 6. Critical End-to-End Data Flows

### Flow 1: Authentication, Demo Login & Tab-Isolated Session Hydration
1. **Login / Register / Demo:** Client submits credentials to `POST /api/auth/login` or `POST /api/auth/register`, or triggers `POST /api/auth/demo` (`{ account: 'alex' | 'maya' }`, gated by `ENABLE_DEMO_LOGIN`, zero demo passwords in frontend bundle).
2. **Issuance:** `authService` validates via Zod (`password` 8–72 chars, `bcryptjs` cost 12), signs `HS256` JWT (`{ sub: user.id }`, `24h` TTL), and returns `{ token, user: UserDTO }`.
3. **Tab Isolation:** `useAuthStore` persists `token` strictly to `sessionStorage['pulsechat_token']`, calls `socketService.connect(token)` (attaching `socket.auth = { token }`), and fetches `GET /api/rooms`, auto-selecting `rooms.find((r) => r.slug === 'general') ?? rooms[0]`.
4. **Reload Hydration & Handshake Check:** On boot, `useAuthStore.hydrate()` sends `GET /api/auth/me`. Both `requireAuth` (REST) and `socketAuthMiddleware` (Socket handshake) verify the JWT signature/expiry and execute a `.lean()` MongoDB existence check—rejecting deleted users with `401 AUTH_INVALID` / `AUTH_INVALID` rather than crashing on `null`.

### Flow 2: Public Room Creation & Race-Safe Room Switching
```text
Client (useChatStore)                              Server (Express + Socket.io)
  |-- POST /api/rooms { name, description } ---------> sanitizeText + slugify + Room.create
  |<-- 201 { room } ---------------------------------- io.emit('room:created', { room }) [all sockets]
  |
  | switchRoom(roomB.id):
  |   1. seq = ++roomSwitchSeq; abort old AbortController
  |   2. activeRoomId = roomB.id; stop typing in Room A
  |   3. socket.emit('room:join', { roomId: roomB.id }, ack) -----> rateLimit(20/10s)
  |   4. fetch GET /api/rooms/:id/messages (AbortSignal)            leave old currentRoomId
  |                                                                 join roomB + update Presence/Typing
  |<-- ack { ok: true, roomId, onlineUsers, typingUsers } ----------
  |<-- 200 { messages, hasMore, nextCursor } -----------------------
  |   5. Commit ONLY IF seq === roomSwitchSeq && activeRoomId === roomB.id
```
- **Boot & Reconnect Join Guarantee:** On **every** Socket `connect` event, `socketService.ts` emits `room:join` for `useChatStore.getState().activeRoomId`, resolving initial-boot races where `fetchRooms()` finishes before the WebSocket handshake completes.
- **`room:join` Ack Failure Recovery:** If `room:join` returns `{ ok: false, error }` while `seq === roomSwitchSeq`: `RATE_LIMITED` schedules one automatic retry after `1000ms` (re-checking `seq`); `NOT_FOUND` prunes the missing room from `rooms` and falls back to `#general`.
- **Event Bucketing:** Incoming `message:new`, `presence:room_users`, and `typing:update` are keyed strictly by `payload.roomId`, preventing cross-room leakage.

### Flow 3: Idempotent Real-Time Messaging (`E11000`, Offline Short-Circuit & Late-Retry Sorting)
```text
Client (Tab 1)                                     Server (handlers.ts -> messageService)
  |-- generate clientMessageId = uuid()
  |-- append temp_<cid> (status: 'sending')
  |
  | [IF !socketService.isConnected()] -> immediately mark status: 'failed' (NO socket.emit / sendBuffer!)
  |
  | [IF connected] -- message:send { roomId, content, clientMessageId } (10_000ms timeout) -->
  |                                                  1. assert socket.data.currentRoomId === roomId (else NOT_IN_ROOM)
  |                                                  2. rateLimit (5/5000ms) + sanitizeText (1..2000)
  |                                                  3. Message.create(...)
  |                                                     - Fresh insert: update Room.lastMessageAt,
  |                                                       clear sender typing, io.to(roomId).emit('message:new'),
  |                                                       ack({ ok: true, message })
  |                                                     - E11000 duplicate: findOne({ roomId, clientMessageId }),
  |                                                       SKIP broadcast, ack({ ok: true, message })
  |<-- message:new OR ack (whichever arrives first) --
  |-- remove temp_<cid>, merge by id/clientMessageId, sort persisted ascending by (createdAt, id)
  |-- [IF ack error or 10_000ms TIMEOUT] -> status: 'failed'; Retry reuses EXACT clientMessageId
```

### Flow 4: Backward `beforeCursor` Pagination & Unified `afterCursor` Backfill
1. **Upward History (`loadOlderMessages`):** Captures `prevScrollHeight` and `prevScrollTop`, fetches `GET /api/rooms/:roomId/messages?beforeCursor=<oldestCursor>&limit=30`, prepends deduped items, updates `oldestCursor` (leaving `newestCursor` untouched), and restores `scrollTop = el.scrollHeight - prevScrollHeight + prevScrollTop` in `useLayoutEffect`. Live arrivals auto-scroll only when within `120px` of bottom (or sender is self); otherwise `MessageList` shows the `"New messages ↓"` pill.
2. **Unified Backfill (`syncMissedMessages`):** Invoked identically on **both** Socket reconnect (`hasConnectedOnce === true`, alongside `GET /api/rooms`) and **room re-entry** (`bucket.initialized === true`). Calls `GET /api/rooms/:roomId/messages?afterCursor=<newestCursor>&limit=100`:
   - `hasMore === false`: merges missed messages seamlessly while preserving older loaded history and `oldestCursor`.
   - `hasMore === true` (>100 missed) or `!newestCursor`: replaces persisted messages with a fresh `GET ?limit=30` while preserving any local `sending`/`failed` optimistic bubbles not already present in the fresh 30.

### Flow 5: Multi-Tab Deduplicated Room Presence
1. `PresenceStore.join(roomId, user, socketId)` adds `socketId` to `userId`'s `Set<string>`. `room:join` ack always returns the full `onlineUsers[]` roster to the joining socket.
2. Only on `0 -> 1` socket transition (`becameOnline === true`) does the server broadcast `presence:room_users` to `io.to(roomId)` and `room:presence_count` globally (`io.emit`) so non-active sidebar badges stay synchronized without polling `GET /api/rooms`.
3. On `room:leave`, room switch, or `disconnect`, `PresenceStore.leave(...)` removes `socketId` and broadcasts updates strictly on `1 -> 0` transition (`becameOffline === true`). Opening 2 tabs as `Alex` keeps room count at `1`; closing Tab 1 leaves count at `1`; closing Tab 2 drops it to `0`.

### Flow 6: Server-Authoritative Typing TTL & Instant Multi-Tab Cleanup
1. **Client Cadence (`MessageComposer.tsx`):** Throttles `typing:start` to max `1 / 1500ms`, debounces `typing:stop` after `2000ms` idle, and emits `typing:stop` immediately on submit, empty input, blur, unmount, or room switch.
2. **Server Authority (`TypingStore`):** `startTyping(roomId, userId, username, socketId, onExpire)` cancels any prior timer for `(roomId, userId)`, stores `{ username, socketId, timer }`, arms a **`4000ms`** auto-expiry timer, and broadcasts canonical `typing:update { roomId, typingUsers[] }` snapshots (never incremental add/remove deltas) to `io.to(roomId)`.
3. **Instant Multi-Tab Tab-Close Cleanup:** On `disconnect` or `room:leave`, `typingStore.clearSocket(roomId, userId, socketId)` immediately clears the entry if `entry.socketId === socketId` and broadcasts `typing:update`, eliminating the 4-second ghost delay when a user closes their typing tab while keeping a second tab open in the same room. `message:send`, `typing:stop`, and switching rooms call `stopTyping(roomId, userId)` unconditionally.

---

## 7. Security, Resilience, and Failure-Mode Architecture

### Defense-in-Depth Pipeline
- **XSS & Plain-Text Integrity:** React escapes all text nodes natively; `dangerouslySetInnerHTML` is strictly prohibited. `server/src/lib/sanitize.ts` strips ASCII control characters `[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]`, collapses `> 3` consecutive newlines, and trims without HTML-entity-encoding into MongoDB (preventing `&amp;` corruption). `helmet` enforces `Content-Security-Policy: default-src 'none'` and `X-Content-Type-Options: nosniff` on API responses.
- **Payload & Rate-Limit Controls:**
  - Body/frame ceiling: `16kb` on Express JSON and Socket.io `maxHttpBufferSize`.
  - REST (`express-rate-limit`, `trust proxy = 1` in prod): `/api/auth/register` & `/api/auth/login` `15/15m`; `/api/auth/demo` `30/15m`; `POST /api/rooms` `5/10m` (`req.user?.id ?? req.ip`); global `/api/*` `120/1m` → canonical `429 RATE_LIMITED`.
  - Socket (`SocketRateLimiter` sliding window per `userId`): `message:send` `5/5000ms` (`RATE_LIMITED` ack); `typing:start` `2/1000ms` (silent drop); `room:join` `20/10000ms` (`RATE_LIMITED` ack).
- **Auth Expiry & Reconnect Termination:** On `401` REST or Socket `connect_error` (`AUTH_EXPIRED` / `AUTH_INVALID`), `socketService` halts reconnection immediately (`disconnect()`) and triggers `useAuthStore.getState().logout('Session expired. Please sign in again.')`.
- **Render Cold-Start Resilience:** `api.ts` notifies `ConnectionBanner` (`role="status"`) whenever an initial auth/rooms request exceeds `3000ms`, displaying the non-blocking cold-start wake-up notice while Socket.io keeps retrying until the container responds.
- **Graceful Shutdown (`server.ts`):** `SIGTERM` and `SIGINT` invoke `cleanup()` (`typingStore.clearAll()`, `socketRateLimiter.stopCleanup()`, `presenceStore.clear()`, `io.close()`), close `httpServer`, and call `mongoose.disconnect()` so zero timers or sockets dangle.

### Failure-Mode Matrix
| Failure Trigger | Architectural Component | Exact Mitigation & Recovery |
| :--- | :--- | :--- |
| Ack dropped after DB write; user clicks Retry | `Message` unique index + `messageService` + `useChatStore` | MongoDB `E11000` caught; server returns canonical `MessageDTO` without re-broadcasting; client deduplicates by `id`/`clientMessageId`. |
| User submits message while socket disconnected | `useChatStore.sendMessage` | Short-circuits to `status: 'failed'` without calling `socket.emit` (no hidden `sendBuffer` replay); manual Retry reuses `clientMessageId`. |
| Network drops for 30s; >100 messages sent while away | `socketService` + `useChatStore.syncMissedMessages` | Reconnect auto-emits `room:join`, refreshes rooms, calls `?afterCursor`; `hasMore: true` triggers fresh `?limit=30` while preserving local `failed`/`sending` bubbles. |
| Rapid 10-click room switching | `useChatStore.switchRoom` + `SocketRateLimiter` (`20/10000ms`) | `AbortController` + monotonic `roomSwitchSeq` discard stale responses; `20/10000ms` window allows rapid clicks; `RATE_LIMITED` ack runs 1 guarded `1000ms` retry. |
| Typing user closes browser tab abruptly (single or multi-tab) | `TypingStore` + `handlers.ts` | `clearSocket` clears immediately on `disconnect`; `4000ms` TTL clears half-open TCP hangs automatically; canonical `typingUsers[]` broadcast prevents client drift. |
| Unexpired JWT for deleted DB user | `requireAuth` + `socketAuthMiddleware` | `.lean()` MongoDB lookup rejects with `401 AUTH_INVALID` / Socket `AUTH_INVALID` and terminates reconnect loop. |
| Malformed cursor, dual cursors, or invalid `ObjectId` | `validate.ts` + `parseCompositeCursor` + `errorHandler.ts` | Caught before/at service boundary and serialized as `400 VALIDATION_ERROR`, never `500 CastError`. |
| Production boot with wildcard `CLIENT_ORIGIN=*` or weak `JWT_SECRET` | `server/src/config/env.ts` | `parseEnv()` throws synchronously before binding any port. |

---

## 8. Testing Architecture and Post-MVP Evolution Path

### Isolated Incremental TDD Architecture
- **Server Test Harness (`server/tests/setup.ts`, `vitest.config.ts`):** Runs sequentially (`fileParallelism: false`) in Node against an ephemeral `mongodb-memory-server` instance (or `MONGODB_TEST_URI` strictly validated by `assertSafeTestDbUri()` to require a `_test` or `-test` DB suffix). Every test file boots isolated `createApp()` + `createSocketServer(httpServer)` on ephemeral port `0` (`supertest` + `socket.io-client`), clears collections in `beforeEach`, and invokes `cleanup()` + `httpServer.close()` in `afterEach` with `mongoose.disconnect()` + `mongoServer.stop()` in `afterAll`.
- **Client Test Harness (`client/vitest.config.ts`, `setupTests.ts`):** Runs in `jsdom` with `@testing-library/react`, `@testing-library/user-event`, and `@testing-library/jest-dom`, targeting pure formatters, Zustand store invariants (auth isolation, room-switch races, optimistic reconciliation, cursor sync, reconnect/join recovery), and component accessibility/XSS escaping.

### Review Focus Boundary Traceability
| Review Focus Edge Case | Architectural Boundary Verified | Owning Test Suites |
| :--- | :--- | :--- |
| 1. Control-char / whitespace-only payloads (`"\u0000\u0007  \n\t"`) | `lib/sanitize.ts` → `roomService` & `messageService` | `rooms.test.ts`, `realtime-messaging.test.ts` |
| 2. Malformed cursors, dual cursors, invalid `ObjectId` params | `parseCompositeCursor` + `errorHandler.ts` | `rooms.test.ts`, `pagination.test.ts` |
| 3. Valid unexpired JWT for deleted user | `requireAuth` + `socketAuthMiddleware` (`.lean()` DB check) | `auth.test.ts`, `socket-auth-rooms.test.ts` |
| 4. Same-millisecond `createdAt` tie across pagination boundary | `{ roomId: 1, createdAt: -1, _id: -1 }` `$or` tie-break | `pagination.test.ts` |
| 5. Multi-tab same-user typing tab close | `TypingStore.clearSocket` vs. `PresenceStore.leave` | `typing.test.ts` |

### Post-MVP Evolution Path (Explicitly Out of Scope During Sprints 1–7)
Current MVP excludes private/invite rooms, 1:1 DMs, file/media uploads, reactions/threads/`@mentions`, read receipts, full-text search, OAuth/email verification/refresh rotation, WebRTC, push notifications, PWA offline queues, and Redis clustering (while P1 stretch items—sidebar unread badges, Light Mode toggle, edit/delete own message—remain deferred until all 15 tasks and live QA pass).

When scaling beyond a single Node instance or adopting a custom domain post-MVP:
1. **Horizontal Socket.io Clustering:** Attach `@socket.io/redis-adapter` backed by managed Redis so `io.to(roomId)` and global `room:created` / `room:presence_count` fan out across multiple Node replicas behind a sticky-session load balancer.
2. **Distributed Presence, Typing & Rate Limits:** Replace process-local `PresenceStore`, `TypingStore`, and `SocketRateLimiter` maps with Redis structures (`SADD`/`SCARD` socket sets with heartbeat TTLs, expiring typing keys with keyspace/pub-sub notifications, and Redis Lua sliding-window counters) behind the existing store method signatures so `handlers.ts` requires minimal changes.
3. **Custom Apex Domain Token Upgrade:** Once frontend (`app.example.com`) and API (`api.example.com`) share one apex domain, replace `sessionStorage` 24h JWTs with a short-lived (`15m`) in-memory access token paired with an `HttpOnly; Secure; SameSite=Lax` refresh cookie and rotation endpoint.
