# AGENTS.md — PulseChat Engineering Rulebook

Authoritative execution rules for main agents and subagents building **PulseChat** (Tasks 1–15 across Sprints 1–7, Dec 7–13, 2026). Every rule derives strictly from `docs/PRD.md` and `docs/superpowers/plans/2026-12-05-real-time-chat-app.md`.

---

## 1. Source of Truth and Escalation Policy

Resolve ambiguity strictly in this priority order:
1. `docs/PRD.md` (locked product requirements, schemas, REST/Socket contracts, security/performance guardrails, UI palette, scope boundaries).
2. `docs/superpowers/plans/2026-12-05-real-time-chat-app.md` (task decomposition for Tasks 1–15, exact file paths, TypeScript signatures, TDD assertions, Review Focus pins).
3. Existing verified code in the repository (only where consistent with #1 and #2).

**Escalation rule:** STOP immediately and ask the user whenever:
- A requirement or interface conflicts across the PRD, plan, or existing code.
- A required package, environment variable, or external credential is missing.
- Implementing a task appears to require altering a locked DTO, Socket event, MongoDB index, rate limit, or scope boundary.

Never silently improvise workarounds, weaken security checks, or widen scope.

---

## 2. Architecture and Folder Boundaries

Maintain a single Git repository with **self-contained `client/` and `server/` TypeScript packages**. **Do NOT use npm workspaces** or a shared cross-package build module. Root `package.json` exists solely for concurrent local dev startup (`concurrently`).

### Server Layering (`server/src/`)
- `routes/` (`index.ts`, `authRoutes.ts`, `roomRoutes.ts`): URL mapping and middleware wiring only.
- `middleware/` (`auth.ts`, `validate.ts`, `rateLimiter.ts`, `errorHandler.ts`): auth guards, Zod validation, rate limits, canonical error serialization.
- `controllers/` (`healthController.ts`, `authController.ts`, `roomController.ts`, `messageController.ts`): HTTP parsing and status/JSON responses ONLY. **Zero Mongoose queries inside controllers.**
- `services/` (`seedService.ts`, `authService.ts`, `roomService.ts`, `messageService.ts`): all business logic, sanitization, DTO mapping, and Mongoose access so REST controllers and Socket.io handlers share one source of truth.
- `models/` (`User.ts`, `Room.ts`, `Message.ts`): Mongoose schemas and indexes.
- `lib/` (`AppError.ts`, `sanitize.ts`): typed domain errors and text normalizer.
- `config/` (`env.ts`, `db.ts`): fail-fast Zod env parser and Mongoose lifecycle.
- `types/` (`contracts.ts`, `express.d.ts`): canonical wire DTOs, Socket event maps, `req.user` augmentation.
- `sockets/` (`index.ts`, `socketAuth.ts`, `presenceStore.ts`, `typingStore.ts`, `socketRateLimiter.ts`, `handlers.ts`): Socket.io auth, stores, rate limits, and handlers.
- **Factory decoupling:** `app.ts` (`createApp`) and `sockets/index.ts` (`createSocketServer`) MUST stay decoupled from `server.listen()` (kept strictly in `server.ts`) so integration tests bind ephemeral port `0`.

### Client Layering (`client/src/`)
- `types/contracts.ts`: manually mirrored verbatim from `server/src/types/contracts.ts`, plus `ClientMessage extends MessageDTO`.
- `lib/` (`api.ts`, `socketService.ts`, `formatters.ts`): thin native `fetch` client, singleton Socket.io controller, pure formatters.
- `stores/` (`useAuthStore.ts`, `useSocketStore.ts`, `useChatStore.ts`): Zustand state slices.
- `pages/` (`LoginPage.tsx`, `RegisterPage.tsx`, `ChatPage.tsx`) and `components/`:
  - `layout/` (`Sidebar.tsx`, `MobileDrawer.tsx`, `ConnectionBanner.tsx`)
  - `rooms/` (`RoomItem.tsx`, `CreateRoomModal.tsx`)
  - `chat/` (`ChatHeader.tsx`, `PresencePopover.tsx`, `MessageList.tsx`, `MessageBubble.tsx`, `TypingIndicator.tsx`, `MessageComposer.tsx`)
- **Socket & state boundary:** Keep the Socket.io instance strictly inside `socketService.ts`. **NEVER** store sockets in React component state or Context. Access Zustand from `socketService.ts` exclusively via `.getState()`. Use granular selectors so `TypingIndicator` updates never re-render `MessageList`.

---

## 3. Approved Tech Stack and Dependency Freeze

Install and use **only** the approved packages below:
- **Root Dev:** `concurrently`.
- **Backend (`server/`):** Node.js 20+, TypeScript 5+, `express` (v4), `socket.io` (v4), `mongoose` (v8), `zod`, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`, `tsx`, plus required `@types/*` devDependencies.
- **Backend Testing (`server/`):** `vitest`, `supertest`, `socket.io-client`, `mongodb-memory-server`.
- **Frontend (`client/`):** `react` (18), `react-dom` (18), `vite`, `@vitejs/plugin-react`, `typescript`, `tailwindcss` (with standard Tailwind build peer deps), `zustand`, `socket.io-client`, `lucide-react`, `react-router-dom`, plus required `@types/*` devDependencies.
- **Frontend Testing (`client/`):** `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`.

**Forbidden without explicit user approval:**
- Adding any unlisted runtime or dev dependency.
- Switching libraries (e.g., native `bcrypt`, Axios, Redux, TanStack Query, Prisma).
- Installing external UI component kits (MUI, Chakra, AntD, shadcn).

---

## 4. Command Execution Policy

### Tier 1 — Run Freely (No Approval Needed)
- Server checks: `npm --prefix server run typecheck`, `npm --prefix server run build`, `npm --prefix server test`, `npm --prefix server test -- tests/<file>.test.ts`.
- Client checks: `npm --prefix client run typecheck`, `npm --prefix client run build`, `npm --prefix client test`, `npm --prefix client test -- src/<path>.test.ts`.
- Read-only Git inspection (`git status`, `git diff`, `git log`) and task-scoped `git add` + `git commit` after passing all verification gates.

### Tier 2 — Require Explicit User Approval
- Installing or upgrading dependencies (`npm install`, `npm ci`, `npm update`) outside the approved Task 1 / Task 3 scaffold steps or adding any unlisted package.
- Creating or editing deployment configurations (`client/vercel.json`, Render/Vercel/Atlas settings) outside Task 15.
- Running database migrations, standalone seed runs against non-memory databases, or long-running background dev servers.

### Tier 3 — Strictly Forbidden
- Destructive filesystem deletions (`rm -rf`, `Remove-Item -Recurse -Force` on workspace or parent directories).
- Rewriting or force-pushing Git history (`git push --force`, `git reset --hard` on committed work).
- Reading, printing, committing, or mutating production `.env` secrets.
- Running Vitest or any automated test against a production, development, or MongoDB Atlas URI.

---

## 5. Coding Standards and Design Constraints

- **TypeScript Strictness:** Enforce `"strict": true` in both `server/tsconfig.json` and `client/tsconfig.json`. Eliminate `any` on all exported DTOs, service signatures, store slices, and Socket event payloads. Keep `server/src/types/contracts.ts` and `client/src/types/contracts.ts` synchronized.
- **Mongoose Read Performance:** Append `.lean()` to all read-only queries (`listRooms`, `getRoomMessages`, `requireAuth` and `socketAuth` user lookups).
- **Canonical Error Envelopes:**
  - HTTP 4xx/5xx responses MUST pass through `AppError` and `errorHandler.ts` as `{ error: { code, message, details? } }` using `VALIDATION_ERROR`, `AUTH_REQUIRED`, `AUTH_INVALID`, `AUTH_EXPIRED`, `CONFLICT`, `NOT_FOUND`, `RATE_LIMITED`, or `INTERNAL_ERROR`.
  - Socket failure acks MUST return `{ ok: false, error: { code, message } }` (including `NOT_IN_ROOM` when `socket.data.currentRoomId !== roomId`).
- **Dark Mode Palette (Default, Pure Tailwind CSS, WCAG AA ≥ 4.5:1):**
  - Canvas `#0B0F17`, Sidebar `#111827`, Surface `#1A2234`, Hover `#232E45`, Border `#263147`.
  - Text: Primary `#F8FAFC`, Secondary `#94A3B8`, Muted `#8B9BB4`.
  - Accent & Own Bubble/CTA: `#0D6B63` (`#FFFFFF` text, hover `#0F766E`, own meta `#CCFBF1`), Bright Accent / Focus Ring `#2DD4BF`.
  - Status: Online `#22C55E`, Warn `#F59E0B`, Error `#F87171`.
- **Accessibility & Responsive Spec:**
  - Landmarks: `<aside aria-label="Chat rooms">`, `<main>`, `<header>`, `<form>`.
  - Live regions: `MessageList` (`role="log" aria-live="polite" aria-relevant="additions"`), fixed-height `h-6` `TypingIndicator` (`aria-live="polite" aria-atomic="true"`), `ConnectionBanner` (`role="status"`).
  - Focus & keyboard: `focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2`; `role="dialog" aria-modal="true"` with `Escape` close and focus return on `CreateRoomModal` and `MobileDrawer`; `aria-label` on icon-only buttons; `>= 44×44px` mobile touch targets; zero horizontal overflow at `375×812`.

---

## 6. Non-Negotiable Technical Invariants

Violating any invariant below is a blocking defect:

1. **Auth, Passwords & Tab-Isolated JWT Storage**
   - Hash passwords with `bcryptjs` cost `12` (`8–72` chars); mark `passwordHash` `select: false` and never serialize it.
   - Sign JWTs with `HS256`, `24h` TTL, `{ sub }` claim, enforcing `JWT_SECRET.length >= 32` in `env.ts`.
   - Store the client token **exclusively in `sessionStorage` under key `pulsechat_token`** (NEVER `localStorage`, NEVER cookies). Send via `Authorization: Bearer <token>` (REST) and `socket.auth = { token }` (Socket.io).
   - Demo sign-in MUST call `POST /api/auth/demo` (`{ account: 'alex' | 'maya' }`, gated by `ENABLE_DEMO_LOGIN`), never embed demo passwords in client code.
2. **Canonical Wire DTOs**
   - Wire payloads and `useChatStore` MUST strictly match `UserDTO`, `RoomDTO`, `MessageDTO`, `PresenceUser`, `TypingUser`, and client-only `ClientMessage` (`status: 'sending' | 'sent' | 'failed'`, optional `errorMessage`), exposing `id`, `sender: { id, username, avatarColor }`, and `cursor: "${createdAt}|${id}"`.
   - Keep `_id`, `senderId`, `senderSnapshot`, `usernameLower`, `sortOrder`, and `passwordHash` private to MongoDB.
3. **MongoDB Indexes & Default Room Pinning**
   - `users`: unique `{ email: 1 }`, unique `{ usernameLower: 1 }`.
   - `rooms`: unique `{ slug: 1 }`, compound `{ sortOrder: 1, lastMessageAt: -1, createdAt: 1 }`. Seeded defaults MUST pin `#general` (`sortOrder: 1`), `#random` (`2`), `#engineering` (`3`); user rooms default to `100`. Client auto-selects `rooms.find((r) => r.slug === 'general') ?? rooms[0]`.
   - `messages`: compound `{ roomId: 1, createdAt: -1, _id: -1 }` and **unique** `{ roomId: 1, clientMessageId: 1 }`.
4. **Idempotent Messaging, Offline Short-Circuit & Client Cap**
   - Catch MongoDB `E11000` in `messageService.createMessage`, return existing canonical `MessageDTO` with `isDuplicate: true` in `ack`, and **skip** broadcasting `message:new`.
   - Keep composer enabled when disconnected; if `!socketService.isConnected()`, short-circuit directly to `status: 'failed'` without calling `socket.emit` (avoiding hidden Socket.io `sendBuffer` replays). Online `message:send` uses a `10_000ms` ack timeout (`TIMEOUT`).
   - Retries MUST reuse the exact original `clientMessageId`. Reconcile persisted (`status === 'sent'`) items into canonical ascending `(createdAt, id)` order (anchoring local `sending`/`failed` items after them) and cap persisted memory per room at `300`.
5. **Composite-Cursor Pagination & Unified Sync**
   - Use strictly composite `${createdAt}|${id}` cursors (`limit` default `30`, max `100`, mutually exclusive `beforeCursor` or `afterCursor`). **NEVER use MongoDB `.skip()`.**
   - `nextCursor` MUST be `messages[0].cursor` for initial/`beforeCursor`, `messages[messages.length - 1].cursor` for `afterCursor`, and strictly `null` when `hasMore === false`.
   - Derive `oldestCursor` and `newestCursor` strictly from persisted (`status === 'sent'`) items. Both reconnect and initialized room re-entry MUST use `syncMissedMessages` (`afterCursor`), preserving local `failed`/`sending` bubbles across >100-message resets.
6. **Socket Contract, Single-Room Isolation & Race Guards**
   - Lock exact event names: Client→Server `room:join`, `room:leave`, `message:send`, `typing:start`, `typing:stop`; Server→Client `message:new`, `presence:room_users`, `room:presence_count`, `typing:update`, `room:created`, `error:event`.
   - Enforce one active room per socket via `socket.data.currentRoomId`. Auto-emit `room:join` on every `connect` event if `activeRoomId` is set.
   - Guard client room switches with `AbortController` + monotonic `roomSwitchSeq`. Recover `room:join` ack failures (`RATE_LIMITED` → single `1000ms` retry guarded by `seq`; `NOT_FOUND` → prune room & fallback to `#general`). Halt reconnect and call `logout()` immediately on `AUTH_EXPIRED`/`AUTH_INVALID`.
7. **XSS Sanitization, Payload Limits & CORS**
   - Plain-text only; **strictly forbid `dangerouslySetInnerHTML`**.
   - Strip ASCII control chars `[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]` on server via `sanitizeText` without HTML-entity-encoding into MongoDB.
   - Cap both `express.json({ limit: '16kb' })` and Socket.io `maxHttpBufferSize: 16 * 1024`.
   - Enable `helmet` (`defaultSrc: ["'none'"]` CSP, `nosniff`), set `trust proxy = 1` in production, apply identical `CLIENT_ORIGIN` allowlists to Express and Socket.io, and fail fast if `CLIENT_ORIGIN` contains `*` when `NODE_ENV === 'production'`.
8. **Rate Limiters**
   - REST (`express-rate-limit`): `/api/auth/register` & `/api/auth/login` `15/15m`; `/api/auth/demo` `30/15m`; `POST /api/rooms` `5/10m` (`req.user?.id ?? req.ip`); global `/api/*` `120/1m`.
   - Socket (`SocketRateLimiter` sliding window per `userId`): `message:send` `5/5000ms`; `typing:start` `2/1000ms` (silent drop); `room:join` `20/10000ms`.
9. **Typing TTL & Multi-Tab Presence**
   - Client throttles `typing:start` (`1500ms`) and debounces `typing:stop` (`2000ms` idle + immediate on send/clear/blur/switch).
   - Server `TypingStore` enforces authoritative `4000ms` TTL, tracks `socketId` so closing a typing tab clears typing immediately even if a second tab remains connected, and broadcasts canonical `typingUsers[]` snapshots (never incremental deltas).
   - Server `PresenceStore` deduplicates sockets via `Map<roomId, Map<userId, { user, sockets: Set<string> }>>`.

---

## 7. Incremental TDD, Review Focus, and Verification Gates

- **Fail-First TDD Every Sprint:** Stand up Vitest harnesses in Sprint 1 (Tasks 1 & 3). In every task across Sprints 1–6, write failing tests first, verify failure, implement minimal passing code, and verify green before committing.
- **Database Isolation Guard:** `server/tests/setup.ts` MUST run on `mongodb-memory-server` (or `MONGODB_TEST_URI` only when the DB name ends with `_test` or `-test`) and enforce `assertSafeTestDbUri()` to reject all other URIs immediately.
- **Clean Teardown (Zero Open Handles):** Every integration test and server shutdown MUST invoke `cleanup()` (`typingStore.clearAll()`, `socketRateLimiter.stopCleanup()`, `io.close()`, `mongoose.disconnect()`, `mongoServer.stop()`).
- **Mandatory Review Focus Edge Cases (Must Stay Pinned in Owning Suites):**
  1. Control-char / whitespace-only payloads (`"\u0000\u0007  \n\t"`) rejected with `VALIDATION_ERROR` (Tasks 4 & 7).
  2. Malformed cursors, dual cursors, or invalid `ObjectId` params return `400 VALIDATION_ERROR`, never `500 CastError` (Tasks 4 & 9).
  3. Valid unexpired JWT for a deleted user rejected with `401 AUTH_INVALID` on `GET /api/auth/me` and `AUTH_INVALID` on socket handshake (Tasks 2 & 6).
  4. Same-millisecond `createdAt` tie across pagination boundary tie-breaks on `_id` with zero skips or duplicates (Task 9).
  5. Multi-tab same-user typing tab close clears typing immediately while keeping the user online via remaining tab (Task 11).
- **Pre-Commit Verification Gate:** Run and read fresh exit-`0` output before EVERY commit:
  - `npm --prefix server run typecheck` and `npm --prefix server test` (when `server/` changes).
  - `npm --prefix client run typecheck` and `npm --prefix client test` (when `client/` changes).
  - Never claim passing tests or builds without fresh command output in the current turn.

---

## 8. Sprint Discipline, Subagent Workflow, and Hard Scope Exclusions

- **Sequential One-Task Execution:** Execute strictly one numbered task (`Task 1`–`Task 15`) at a time in order. Never start Sprint `N+1` while any Sprint `N` test or DoD gate is red.
- **No Premature Pull-Forward:** Strictly obey sprint fences (no Socket.io in Sprints 1–2, no typing/presence in Sprint 3, no typing in Sprint 4, no deployment configs before Sprint 7).
- **Protected Files:** Do NOT edit `docs/PRD.md`, `docs/superpowers/plans/2026-12-05-real-time-chat-app.md`, `AGENTS.md`, or previously verified sprint files unless explicitly listed in the active task's `Modify:` section or approved by the user.
- **Subagent Handoff Protocol:** Subagents read only their assigned task, its referenced interfaces, and this file; report exact modified files and fresh verification outputs; and escalate immediately on conflicts.
- **Hard Scope Exclusions (Strictly Forbidden During Sprints 1–7):**
  - Private, password-protected, or invite-only rooms; role moderation (admin/kick/ban).
  - 1:1 Direct Messages (DMs).
  - File, image, audio, or video uploads; link unfurling / OpenGraph previews.
  - Message reactions, emoji pickers, threaded replies, or `@mentions` autocomplete.
  - Per-user read receipts or full-text message search.
  - OAuth, email verification, password reset emails, or refresh-token rotation.
  - Redis Socket.io adapter / multi-node horizontal clustering.
  - WebRTC voice/video, browser push notifications, or PWA offline write queues.
- **P1 Stretch Lock:** Sidebar unread badges, Light Mode toggle, and edit/delete own message are strictly deferred until all 15 tasks and the Sprint 7 live QA checklist pass 100% with user approval.
