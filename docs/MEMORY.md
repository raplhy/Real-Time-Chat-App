# PulseChat — Persistent Project Memory & Decision Ledger (`docs/MEMORY.md`)

Compact persistent context for main agents and fresh subagents building **PulseChat**. Load this file alongside `AGENTS.md` and `docs/PHASES.md` at the start of every task to inherit all locked architectural decisions, boundaries, handoff state, and known pitfalls in seconds.

---

## 1. Project Identity and Document Hierarchy

- **Project:** **PulseChat** — Intermediate-to-production real-time MERN (`MongoDB`, `Express`, `React`, `Node.js`) + `Socket.io` v4 public-room chat application.
- **Execution Envelope:** Solo AI-assisted workflow, **3 hours/day × 7 sprints = 21 hours** (Mon Dec 7 – Sun Dec 13, 2026), **15 sequential TDD tasks**.

### Canonical Document Hierarchy & Precedence
| Tier | File | Role & Authority | Mutability |
| :---: | :--- | :--- | :--- |
| **1 (Highest)** | `docs/PRD.md` | Locked product requirements, personas, schemas, REST/Socket contracts, security/UI guardrails, scope boundaries | **Protected / Locked** |
| **2** | `docs/superpowers/plans/2026-12-05-real-time-chat-app.md` | Locked 15-task TDD execution plan, exact file paths, TypeScript signatures, test assertions, Review Focus pins | **Protected / Locked** |
| **3** | `AGENTS.md` | Enforceable agent rulebook, dependency freeze, 3-tier command policy, verification gates | **Protected / Locked** |
| **4** | `docs/ARCHITECTURE.md` | Runtime topology, module layering, data lifecycles, concurrency invariants, failure-mode matrix, post-MVP scaling | **Locked Reference** |
| **5** | `docs/DESIGN_SYSTEM.md` | Locked 16-hex dark palette, 8 WCAG-verified `avatarColor` swatches, layout blueprints, 13 component state matrices, A11y rules | **Locked Reference** |
| **6** | `docs/api-specification.yaml` | Machine-readable OpenAPI 3.0.3 spec for the 8 REST routes + `x-socketio-contract` vendor extension | **Locked Reference** |
| **Living A** | `docs/PHASES.md` | Live operational tracker (task status, commits, DoD gates, Review Focus verification status) | **Updated Every Task** |
| **Living B** | `docs/MEMORY.md` | Persistent architectural decision register, active session handoff snapshot, completion log, and discovered pitfalls | **Updated Every Task** |

> **Rule:** Living trackers (`docs/PHASES.md`, `docs/MEMORY.md`) record progress and lessons learned; they NEVER override locked specifications (#1–#6).

---

## 2. Locked Architecture and Engineering Decision Register

| ID | Decision | Rationale & Enforced Contract |
| :-: | :--- | :--- |
| **D-01** | **Self-contained `client/` & `server/` TypeScript (`strict: true`) packages; NO npm workspaces** | Avoids cross-directory hoisting/bundler issues when deploying `client/` on Vercel and `server/` on Render; root `package.json` holds `concurrently` only. `server/src/types/contracts.ts` and `client/src/types/contracts.ts` stay manually mirrored verbatim. |
| **D-02** | **Tab-isolated `sessionStorage['pulsechat_token']` HS256 JWT (`24h`) + Demo Alex/Maya** | Avoids cross-site free-tier cookie blocking (`*.vercel.app` ↔ `*.onrender.com`) under Safari ITP and isolates browser tabs so recruiters run Demo Alex (Tab 1) and Demo Maya (Tab 2) without Incognito. `bcryptjs` cost `12` (`8–72` chars); `JWT_SECRET.length >= 32`; `POST /api/auth/demo` (`{ account: 'alex' \| 'maya' }`, gated by `ENABLE_DEMO_LOGIN`) keeps demo credentials out of frontend code. |
| **D-03** | **Strict MongoDB-to-wire DTO boundary + client-only `ClientMessage`** | Wire payloads strictly expose `UserDTO`, `RoomDTO`, `MessageSenderDTO`, `MessageDTO`, `PresenceUser`, and `TypingUser` (`id`, `sender`, `cursor`). Private DB fields (`_id`, `passwordHash`, `senderId`, `senderSnapshot`, `usernameLower`, `sortOrder`, `createdBy`) are never serialized; `ClientMessage` (`status`, `errorMessage`) stays client-only. Read paths append `.lean()`. |
| **D-04** | **MongoDB `E11000` idempotency + pinned default `Room.sortOrder`** | Unique `{ roomId: 1, clientMessageId: 1 }` prevents duplicate message writes under retry races (`messageService.createMessage` catches `E11000`, returns canonical `MessageDTO` with `isDuplicate: true`, and skips `message:new` broadcast). `rooms` compound index `{ sortOrder: 1, lastMessageAt: -1, createdAt: 1 }` pins `#general` (`1`), `#random` (`2`), `#engineering` (`3`) above user rooms (`100`); client auto-selects `slug === 'general'`. |
| **D-05** | **Composite `${createdAt}\|${id}` keyset pagination + unified `afterCursor` backfill** | Eliminates `.skip()` drift in `O(log n)` via `{ roomId: 1, createdAt: -1, _id: -1 }`. `limit` `1..100` (default `30`); `beforeCursor` and `afterCursor` mutually exclusive; `nextCursor` is `messages[0].cursor` (initial/`beforeCursor`), `messages[last].cursor` (`afterCursor`), and `null` when `hasMore === false`. Reconnect and initialized room re-entry share `syncMissedMessages`; client derives cursors strictly from `status === 'sent'` items and caps room memory at `300`. |
| **D-06** | **Zustand + singleton `socketService.ts` via `.getState()` + race/offline guards** | Eliminates stale closures and Context re-render storms (`TypingIndicator` subscribes solely to `typingByRoom[activeRoomId]`, never re-rendering `MessageList`). `switchRoom` uses `AbortController` + monotonic `roomSwitchSeq`; `socketService` auto-emits `room:join` on every `connect`; `room:join` ack recovers `RATE_LIMITED` (`1000ms` single retry) and `NOT_FOUND` (`#general` fallback); offline submit short-circuits directly to `failed` (no hidden `sendBuffer`); online `message:send` enforces `10_000ms` `TIMEOUT` and canonical `(createdAt, id)` sorting on late retry. |
| **D-07** | **Exact 8 REST routes vs. Socket.io v4 boundary + defense-in-depth limits** | REST: `GET /api/health`, `POST /api/auth/{register,login,demo}`, `GET /api/auth/me`, `GET/POST /api/rooms`, `GET /api/rooms/{roomId}/messages`. Socket C→S: `room:join`, `room:leave`, `message:send`, `typing:start`, `typing:stop`; S→C: `message:new`, `presence:room_users`, `room:presence_count`, `typing:update`, `room:created`, `error:event` (ack adds `NOT_IN_ROOM`). Caps: `16kb` REST/Socket. REST limits: `15/15m` auth, `30/15m` demo, `5/10m` create room, `120/1m` global (`trust proxy = 1` in prod). Socket sliding windows: `5/5000ms` messages, `2/1000ms` typing, `20/10000ms` joins. Plain-text `sanitizeText` (no HTML encoding, no `dangerouslySetInnerHTML`), Helmet CSP (`default-src 'none'`, `nosniff`), strict `CLIENT_ORIGIN` allowlist (no `*` in prod). |
| **D-08** | **Server-authoritative `4000ms` typing TTL + multi-tab deduplicated presence** | Client throttles `typing:start` (`1500ms`) and debounces `typing:stop` (`2000ms` idle + immediate on send/clear/blur/switch). `TypingStore` enforces `4000ms` TTL, tracks `socketId` for immediate `clearSocket` on multi-tab close, and broadcasts canonical `typingUsers[]` snapshots. `PresenceStore` deduplicates multi-tab logins via `Map<roomId, Map<userId, { user, sockets: Set<string> }>>`. Fits single-instance Render topology cleanly. |
| **D-09** | **16-hex Crisp Minimalist Dark Mode + 8 WCAG `avatarColor` swatches (Pure Tailwind)** | Locked 16 tokens (`#0B0F17`, `#111827`, `#1A2234`, `#232E45`, `#263147`, `#F8FAFC`, `#94A3B8`, `#8B9BB4`, `#0D6B63`, `#0F766E`, `#CCFBF1`, `#FFFFFF`, `#2DD4BF`, `#22C55E`, `#F59E0B`, `#F87171`) + 8 avatars (`#0D9488`, `#2563EB`, `#0E7490`, `#7C3AED`, `#E11D48`, `#C2410C`, `#D97706`, `#047857`), all ≥ `4.5:1` WCAG AA. Pure Tailwind CSS + `lucide-react`; desktop `260px`/`56px`/`24px`, mobile `<768px` `375×812` `44×44px` `MobileDrawer` (`280px`/`85vw`), `focus-visible` `#2DD4BF` rings. |
| **D-10** | **Fail-first Vitest TDD from Sprint 1 with isolated `mongodb-memory-server`** | `server/tests/setup.ts` enforces `assertSafeTestDbUri()` (rejecting Atlas/dev/prod URIs) and boots decoupled `createApp` / `createSocketServer` on port `0` (`fileParallelism: false`); client runs `jsdom` + Testing Library. Every suite and `SIGTERM`/`SIGINT` invokes `cleanup()` for zero open handles. |

---

## 3. Frozen Boundaries and Out-of-Scope Guardrails

### Hard P0 Out-of-Scope Exclusions (Strictly Forbidden During Sprints 1–7)
- **Unauthorized REST Routes:** No REST logout, token refresh, HTTP message `POST`, or user profile update endpoints.
- **Unauthorized Product Features:** No private/password/invite rooms, role moderation (admin/kick/ban), 1:1 Direct Messages (DMs), file/image/audio/video uploads, link unfurling, emoji pickers, message reactions, threaded replies, `@mentions` autocomplete, per-user read receipts, full-text search, OAuth, email verification, password reset emails, refresh-token rotation, Redis Socket.io adapter / clustering, WebRTC voice/video, browser push notifications, or PWA offline write queues.
- **Unauthorized Dependencies & UI Kits:** No MUI, Chakra, AntD, shadcn, `@radix-ui/*`, `class-variance-authority`, `clsx`, `tailwind-merge`, Axios, Redux, TanStack Query, native `bcrypt`, or Prisma without explicit user approval.

### Deferred P1 Stretch Features (Locked Out Until All 15 Tasks + Live QA Pass 100%)
1. Per-room sidebar unread badges (client-tracked while connected).
2. Light Mode toggle (dark mode is the sole P0 theme).
3. Edit / delete own message.

---

## 4. Session Handoff Snapshot and Completed Work Log

### Active Session Handoff
- **Current Phase:** `Sprint 2 Complete (Tasks 4–5 Done)` — `2026-12-08` (`Execution Mode: Subagent-driven`)
- **Completed & Audited So Far:**
  - `docs/PRD.md`, `docs/superpowers/plans/2026-12-05-real-time-chat-app.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/api-specification.yaml`, `docs/PHASES.md`, `docs/MEMORY.md`
  - **Task 1 (`4f447c5`):** Root `package.json` (`concurrently`), `server/` scaffold (`tsconfig.json` `strict: true`, `vitest.config.ts`), `env.ts`, `db.ts`, `AppError.ts`, `contracts.ts`, `express.d.ts`, `User`/`Room`/`Message` models + indexes, idempotent `seedService.ts`, `healthController.ts`, decoupled `app.ts`/`server.ts`, and isolated `mongodb-memory-server` Vitest harness (`setup.ts`, `seed-health.test.ts` 3/3 passing).
  - **Task 2 (`97167f1`):** `authService`, `validate`, `requireAuth`, `errorHandler`, `authController`, `authRoutes`, `routes/index.ts`, `/api` 404 fallback in `app.ts`; `auth.test.ts` 16/16 (Review Focus #3 REST half verified).
  - **Task 3 (`ab6ee94`):** `client/` Vite + React 18 + TS (`strict: true`) + Tailwind CSS v3 + Vitest (`jsdom`) scaffold, 16-hex `index.css`, verbatim mirrored `contracts.ts` + `ClientMessage`, `api.ts` (Bearer + `3000ms` cold-start subscriber), `useAuthStore` (`sessionStorage['pulsechat_token']` only), `LoginPage` (Demo Alex/Maya), `RegisterPage`, placeholder `ChatPage`, `App.tsx`; `useAuthStore.test.ts` `10/10` passed.
  - **Task 4 (`a02b9b7`):** `lib/sanitize.ts` (`sanitizeText`), `roomService.ts` (`listRooms`, `createRoom`, `findRoomOrThrow`, `slugifyRoomName`), `messageService.ts` (`toMessageDTO`, baseline `getRoomMessages` `limit=30`), `roomController.ts`, `messageController.ts`, `roomRoutes.ts`, mounted `/rooms` in `routes/index.ts`; `rooms.test.ts` `15/15` passed (`38/38` server tests; Review Focus #1 REST half and #2 `roomId` half verified).
  - **Task 5 (`4938a31`):** `formatters.ts`, `useChatStore.ts` (`resetEpoch` + `roomSwitchSeq` + module `AbortController` race guards, `#general` auto-select, sent-only cursors), `Sidebar`, `RoomItem`, `CreateRoomModal`, `ChatHeader`, read-only `MessageList`/`MessageBubble`, dark two-pane `ChatPage`; client `27/27`, server `38/38`. Both Sprint 1 client follow-ups resolved.
- **Exact Next Executable Step:** Execute **`Sprint 3 / Task 6`** (`server/src/sockets/{socketAuth,handlers,index}.ts`, `room:created` broadcast from `POST /api/rooms`, `server.ts` wiring + `cleanup()`, and `server/tests/socket-auth-rooms.test.ts` incl. Review Focus #3 socket half).
- **Active Blockers / Pending User Decisions:**
  1. Awaiting user review of Sprint 2 close-out (Tasks 4–5) before starting Sprint 3 Task 6.
  2. Tier-2 user approvals when running `npm install` outside approved Task 1/Task 3 scaffolding and when provisioning MongoDB Atlas M0 / Render / Vercel in Sprint 7.

### Append-Only Task Completion Log
| Date | Task | Commit | Files Changed | Verification Results | Key Implementation Notes |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `2026-12-05` | `Doc Phase` | `—` | `docs/PRD.md`, `docs/superpowers/plans/2026-12-05-real-time-chat-app.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/api-specification.yaml`, `docs/PHASES.md`, `docs/MEMORY.md` | All automated cross-audits (`0` contradictions), WCAG 2.1 math, and PyYAML + OpenAPI 3.0.3 schema/example validation (`56/56`) passed | All 6 locked specifications and both living trackers initialized cleanly; ready for Sprint 1 Task 1 |
| `2026-12-07` | `Task 1` | `4f447c5` | `package.json`, `package-lock.json`, `server/package.json`, `server/package-lock.json`, `server/tsconfig.json`, `server/vitest.config.ts`, `server/src/**`, `server/tests/{setup,seed-health.test}.ts` | `server` `typecheck` exit `0`, `build` exit `0`, `seed-health.test.ts` `3/3` passed (`MongoMemoryServer`) | Locked 8-hex `AVATAR_COLORS`, `bcryptjs` cost `12` seed, `Room.sortOrder` `1/2/3/100`, unique `(roomId, clientMessageId)` `E11000`, `assertSafeTestDbUri` guard |
| `2026-12-07` | `Task 2` | `97167f1` | `server/src/{services/authService,middleware/{validate,auth,errorHandler},controllers/authController,routes/{authRoutes,index},app}.ts`, `server/tests/auth.test.ts` | `server` `typecheck` exit `0`, `build` exit `0`, `npm test` `19/19` (auth `16`, seed-health `3`) | Cost-12 bcrypt, HS256 `{sub}` JWT, canonical error envelope mapping, JSON 404 fallback, deleted-user JWT → `401 AUTH_INVALID` (Review Focus #3 REST half; Socket half pending Task 6). Non-blocking notes: login timing leak on unknown email (harden before Sprint 7); `process.env.ENABLE_DEMO_LOGIN` runtime re-read in `demoLogin` exists so tests can toggle it |
| `2026-12-07` | `Task 3` | `ab6ee94` | `client/{package.json,package-lock.json,tsconfig.json,tailwind.config.js,postcss.config.js,vite.config.ts,vitest.config.ts,index.html}`, `client/src/{vite-env.d.ts,setupTests.ts,index.css,main.tsx,App.tsx,types/contracts.ts,lib/api.ts,stores/useAuthStore.ts,stores/useAuthStore.test.ts,pages/{LoginPage,RegisterPage,ChatPage}.tsx}` | `client` `typecheck` exit `0`, `build` exit `0`, `client test` `10/10`, `server test` `19/19` | `sessionStorage`-only JWT (`pulsechat_token`), `3000ms` cold-start subscriber, exact 16-hex dark tokens + 8-hex mirrored `AVATAR_COLORS`, Demo Alex/Maya without hardcoded passwords, placeholder `ChatPage`. Non-blocking notes: add Tailwind v3 `opacity: { 12: '0.12' }` (or `/[0.12]`) for `/12` washes; normalize leading `/` before `shouldTrackColdStart(path)` in `api.ts` |
| `2026-12-08` | `Task 4` | `a02b9b7` | `server/src/{lib/sanitize,services/{roomService,messageService},controllers/{roomController,messageController},routes/{roomRoutes,index}}.ts`, `server/tests/rooms.test.ts` | `server` `typecheck` exit `0`, `build` exit `0`, `server test` `38/38` (`rooms` `15`, `auth` `16`, `seed-health` `7`) | `sanitizeText` (CRLF/CR→LF, control-char strip, newline collapse/space, trim, no HTML encoding), pinned `sortOrder` `GET /api/rooms`, `POST /api/rooms` (`409` duplicate slug, `400` empty slug/control-char name — Review Focus #1 REST half), baseline `GET /api/rooms/:roomId/messages` (`limit` 1..100, `.lean()` + safe projection, ascending order, `nextCursor`, malformed `roomId` → `400` — Review Focus #2 `roomId` half). Non-blocking reviewer notes: optional direct unit tests for `sanitizeText(..., { allowNewlines: true })` and `listRooms(onlineCounts)` |
| `2026-12-08` | `Task 5` | `4938a31` | `client/src/{lib/{api,formatters}.ts,lib/{api,formatters}.test.ts,stores/useChatStore.ts,stores/useChatStore.rooms.test.ts,components/{layout/Sidebar,rooms/RoomItem,rooms/CreateRoomModal,chat/ChatHeader,chat/MessageList,chat/MessageBubble}.tsx,pages/ChatPage.tsx}`, `client/tailwind.config.js` | `client` `typecheck` exit `0`, `build` exit `0`, `client test` `27/27`, `server test` `38/38` | Race-safe `switchRoom` (`AbortController` + `roomSwitchSeq`), `resetEpoch` guards stale sessions after `reset()`, `fetchRooms` always clears `roomsLoading`; `#general` auto-select; sent-only cursors. **Sprint 1 follow-ups resolved:** `opacity: { 12: '0.12' }` added to existing `tailwind.config.js`; leading `/` normalized before `shouldTrackColdStart` in `api.ts` (AbortSignal forwarded). Non-blocking notes: no Tab focus trap in `CreateRoomModal`; no component tests for Sidebar/MessageList/modal; modal scrim uses `bg-black/60` |
| *`YYYY-MM-DD`* | *`Task N`* | *`<sha>`* | *`<created/modified paths>`* | *`server/client typecheck & vitest summary`* | *`<contracts/edge-cases verified>`* |

---

## 5. Discovered Pitfalls, Deviations, and Memory Hygiene Protocol

### Known Gotchas & Lessons Learned (Seeded From Specification Audits)
1. **YAML All-Digit ObjectId Coercion (`api-specification.yaml`):** 24-hex ObjectIds containing only digits `0–9` (e.g., `'675300000000000000000001'`) are parsed by YAML 1.1/1.2 as integers unless quoted. Always single-quote string IDs in YAML examples and fixtures.
2. **Preserve Unsent Optimistic Bubbles Across `>100`-Message Resets:** When `syncMissedMessages` receives `hasMore === true` and resets persisted items via `GET ?limit=30`, never drop local `status: 'failed' | 'sending'` bubbles—re-append any whose `clientMessageId` is absent from the fresh 30.
3. **Offline Composer Must Not Use Socket.io `sendBuffer`:** Keep `MessageComposer` enabled while offline, and short-circuit `sendMessage` directly to `status: 'failed'` when `!socketService.isConnected()`. Calling `socket.emit` while disconnected silently queues messages inside Socket.io's `sendBuffer` and replays them unexpectedly on reconnect.
4. **Preventing Client/Server Room Desync Under Rapid Switching:** Keep `room:join` rate limit at `20/10000ms` (not `10/10s`, which trips during 10-click QA after initial join) and handle `{ ok: false }` acks explicitly (`RATE_LIMITED` → single `1000ms` retry guarded by `roomSwitchSeq`; `NOT_FOUND` → prune room & fallback to `#general`).
5. **Sliding Window vs. Token Bucket for `message:send`:** A `1 token/sec` refill bucket allows 6–7 messages across a 2-second burst. Use a strict sliding timestamp window (`5/5000ms`) so bursting 7 messages in 2 seconds deterministically rejects the 6th and 7th.
6. **WCAG AA Foreground Pairing on Teal & Amber Avatars:** `#0D9488` (`3.74:1`) and `#D97706` (`3.19:1`) fail WCAG AA with `#FFFFFF` text; pair both exclusively with `#0B0F17` initials (`5.12:1` and `6.02:1`), while the other 6 swatches pair with `#FFFFFF` (`4.70:1`–`5.70:1`).
7. **Multi-Tab Typing Tab Close (`Review Focus #5`):** Clearing typing only when `PresenceStore` drops to `0` sockets leaves a 4s ghost indicator if Tab 1 types and closes while Tab 2 stays open. Track `socketId` in `TypingStore` and run `clearSocket(roomId, userId, socketId)` on `disconnect` / `room:leave`.
8. **Pinned Default Room Ordering:** Indexing `{ isDefault: -1, lastMessageAt: -1 }` reorders `#engineering` above `#general` after activity. Always index `{ sortOrder: 1, lastMessageAt: -1, createdAt: 1 }` (`1, 2, 3, 100`) and auto-select `slug === 'general'`.
9. **Native `server/.env` Loading & Windows CRLF Handling:** Because `dotenv` is excluded from the approved dependency list, `server/src/config/env.ts` loads `path.resolve(__dirname, '..', '..', '.env')` natively via `loadEnvFile` (working identically under `tsx watch src/server.ts` and `node dist/server.js` without `process.cwd()`). It is strictly bypassed when `NODE_ENV === 'test'` or `VITEST` is set, splits on `/\r?\n/` for Windows CRLF, splits assignments on the first `=`, strips only matching outer quotes without breaking `#` in values, and never overwrites existing `process.env` keys.

### Memory Hygiene & Escalation Protocol
- **At Task Start:** Read `AGENTS.md`, `docs/PHASES.md`, and `docs/MEMORY.md` before writing any test or code. Confirm active task pointer and check Known Gotchas relevant to the owning layer.
- **At Task End (After Fresh Green Verification):** Append one concise row to Section 4's `Task Completion Log`, refresh the `Active Session Handoff` block, and add any newly discovered bug pattern, Windows/PowerShell nuance, or timing pitfall to `Known Gotchas`.
- **Zero Silent Deviations:** Never record an unapproved deviation in `docs/MEMORY.md` to rationalize altering a locked DTO, REST route, Socket event, MongoDB index, hex token, rate limit, or scope exclusion. If a genuine conflict arises, **STOP and escalate to the user immediately** per `AGENTS.md` Section 1.
