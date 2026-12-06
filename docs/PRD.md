# Product Requirements Document (PRD): PulseChat — Real-Time MERN Chat App

**Document Status:** Approved (Design Spec + PRD — locked for implementation)  
**Target Stack:** MongoDB (Mongoose), Express, React (Vite + TypeScript + Tailwind CSS + Zustand), Node.js (TypeScript), Socket.io v4  
**Execution Window:** 7 Consecutive Daily Sprints — Monday, December 7, 2026 to Sunday, December 13, 2026  
**Time Budget:** Strictly 3 hours/day × 7 days = **21 hours total** (Solo AI-assisted vibe coding workflow)  
**Deliverable Standard:** Intermediate-to-production portfolio application with runnable vertical slices at the end of every day

---

## Executive Decision Matrix (Locked Approaches & Trade-Offs)

Every major architectural fork is settled upfront so neither you nor an AI coding agent wastes sprint hours re-debating stack choices.

| Decision Area | Chosen Approach | Alternatives Rejected & Why |
| :--- | :--- | :--- |
| **Language & Repo Layout** | **TypeScript end-to-end** in one Git repo with self-contained `client/` and `server/` packages (plus root `package.json` for concurrent local dev). | Plain JS lets REST/Socket payload drift silently break AI-generated edits. npm workspaces with a shared package add cross-directory build friction on Vercel/Render free tiers. |
| **Room Access Model** | **Public open rooms** with 3 seeded defaults (`#general`, `#random`, `#engineering`) + logged-in user room creation. | Private/invite rooms and 1:1 DMs introduce ACL matrices, invite codes, and DM pair deduplication that consume 6–8 hours of the 21h budget. |
| **Auth & JWT Storage** | **HS256 JWT (24h expiry)** stored in **`sessionStorage`**, passed via `Authorization: Bearer <token>` (REST) and `socket.auth = { token }` (Socket.io); passwords hashed with `bcryptjs` (cost 12). | `HttpOnly SameSite=None` cookies routinely fail across cross-site free-tier domains (`*.vercel.app` ↔ `*.onrender.com`) under Safari ITP without a custom domain. `localStorage` shares tokens across tabs, breaking side-by-side multi-account demos; `sessionStorage` isolates each tab natively. |
| **Message Write & Idempotency** | **Socket.io `message:send` with server `ack`** carrying client-generated UUIDv4 `clientMessageId`, enforced by a **MongoDB unique index on `(roomId, clientMessageId)`**. | REST `POST` + socket fan-out splits error handling across two transports. Omitting a DB-level unique index allows duplicate writes under network retry races. |
| **History & Reconnect Sync** | **Cursor-based (keyset) pagination** via composite `(createdAt, _id)` cursors (`beforeCursor` for older history, `afterCursor` for reconnect backfill). | Offset pagination (`skip`/`limit`) skips or duplicates messages whenever live messages arrive while scrolling upward, and cannot cleanly express missed-message sync. |
| **React State Management** | **Zustand** (`useAuthStore`, `useChatStore`, `useSocketStore`) + thin native `fetch` wrapper + dedicated `socketService.ts` singleton. | React Context + `useReducer` causes stale closures in Socket listeners and full-tree re-renders on typing events. TanStack Query adds cache-reconciliation friction against live Socket streams in a 21h build. |
| **Visual Direction** | **Crisp Minimalist Dark Mode default** (Tailwind CSS + `lucide-react`, WCAG AA ≥ 4.5:1 contrast across all text, bubbles, and interactive controls). | Heavy UI kits (MUI/Chakra) cause styling override churn for AI agents. Plain light-mode boilerplate reads generic in engineering portfolios. |
| **Testing Isolation** | **Vitest + Supertest + `socket.io-client`** against **`mongodb-memory-server`** (with optional `MONGODB_TEST_URI` override and safety guard). | Pointing tests at Atlas risks wiping seeded portfolio data and adds network flakiness to Sprint 7. |

---

## 1. Product Overview, Target Users, and Ruthless Scope Control

### 1.1 Problem Statement
Most portfolio MERN chat apps stop at tutorial-grade Socket.io echo loops: they lose messages during brief network drops, leave permanent "ghost" typing indicators when a user closes a tab, duplicate messages on flaky retries, break pagination as live traffic arrives, leak messages across rooms during rapid switching, and expose unauthenticated sockets.

**PulseChat** solves this by delivering a focused, deeply engineered public-room chat application on the MERN + Socket.io stack. Rather than spreading 21 hours thin across half-built Slack clones, every hour is invested in rock-solid real-time mechanics, clean layering, defensive edge-case handling, crisp dark-mode UX, and frictionless live evaluation.

### 1.2 Primary User Personas
1. **Primary User — Active Room Participant (Developer / Community Member)**
   - **Goal:** Jump into topic-based channels (`#general`, `#random`, `#engineering`, or newly created rooms), read prior context smoothly, see who else is currently in the room, observe live typing activity, and exchange persistent messages with immediate visual feedback across desktop and mobile.
   - **Pain points solved:** Zero lost messages after brief drops, accurate typing/presence states, fast room switching without UI flicker, readable high-contrast interface.
2. **Secondary Evaluator — Technical Recruiter / Hiring Manager**
   - **Goal:** Open the deployed URL in two normal browser tabs side-by-side and prove real-time sync, room isolation, typing indicators, and persistence within **60 seconds** without registering throwaway email accounts or switching to Incognito.
   - **Pain points solved:** One-click Demo Account sign-in (`Alex` and `Maya`) paired with tab-isolated `sessionStorage` JWTs and pre-seeded channels.

### 1.3 Portfolio-Worthy Success Metrics
| Metric | Target | Verification Method |
| :--- | :--- | :--- |
| **Time to Multi-Tab Live Demo** | `< 60 seconds` from opening URL in 2 normal tabs | Manual QA (Demo Alex in Tab 1 + Demo Maya in Tab 2) |
| **Message End-to-End Latency** | `< 150ms` p95 local; `< 400ms` p95 warm Render + Atlas | Browser DevTools Network/WS timestamp delta |
| **Duplicate Persistence Rate** | `0` duplicate DB records on forced retry / double-emit | Sprint 7 automated idempotency test (`E11000` check) |
| **Ghost Typing Residual Time** | `0` stale indicators after `4.0s` TTL or immediate on disconnect/switch | Sprint 7 automated socket test + manual tab-close test |
| **Room Isolation Integrity** | `0` cross-room message or typing leaks during rapid switching | Sprint 7 automated test + 10-click rapid switch QA |
| **Accessibility & Console Hygiene** | WCAG AA `>= 4.5:1` contrast, `0` console errors / React warnings | Chrome DevTools Console + Accessibility audit |
| **Automated Test Pass Rate** | `100%` pass on Sprint 7 integration + store unit suite | `npm test` in `server/` and `client/` |

### 1.4 Ruthless Scope Control

#### Must Have (P0 — Strictly Required Within the 21-Hour Window)
- **Authentication & Demo Access:** Email/username registration, login, `GET /api/auth/me` session restore, logout, password hashing (`bcryptjs` cost 12), `sessionStorage` HS256 JWT (24h), one-click Demo Account sign-in (`Alex` and `Maya`) via `POST /api/auth/demo`.
- **Public Rooms:** Auto-seeded default rooms (`#general`, `#random`, `#engineering`) with starter welcome messages, room directory listing sorted by defaults + recent activity, create new public room modal with real-time broadcast (`room:created`), smooth room switching.
- **Persistent Real-Time Messaging:** Socket.io `message:send` with `ack`, optimistic UI (`sending` → `sent` → `failed` with manual Retry/Dismiss), MongoDB persistence, DB-enforced `(roomId, clientMessageId)` deduplication, live `message:new` fan-out.
- **History & Cursor Pagination:** Load latest 30 messages on room entry, upward cursor pagination (`beforeCursor`) with scroll-anchor preservation, and automatic reconnect gap-fill (`afterCursor`).
- **Accurate Per-Room Typing Indicators:** Throttled `typing:start` (1.5s), debounced `typing:stop` (2.0s idle / send / blur / switch), server-authoritative 4.0s TTL + immediate cleanup on leave/disconnect, canonical `typingUsers[]` broadcast.
- **Room Presence:** Per-room deduplicated online user roster (`Map<roomId, Map<userId, Set<socketId>>>`), live online count in room header + sidebar room badges, clickable online members popover.
- **Connection Reliability & Guardrails:** Automatic reconnect with exponential backoff, missed-message sync, race-condition protection on rapid room switching (`AbortController` + sequence guard), XSS-safe plain-text rendering + Helmet CSP, REST + Socket rate limiting, strict CORS allowlist.
- **Responsive Minimalist Dark UI & A11y:** Two-pane desktop layout, mobile slide-over room drawer, fixed-height typing bar, loading/empty/error/cold-start states, keyboard navigation, WCAG AA contrast.
- **Testing & Production Deployment:** Isolated Sprint 7 automated test suite (`mongodb-memory-server`), MongoDB Atlas M0 + Render + Vercel deployment, pre-launch QA verification.

#### Optional Stretch (P1 — ONLY If Ahead of Schedule & P0 Is 100% Verified)
1. **Per-Room Unread Badges:** Client-tracked unread message counts on non-active rooms in the sidebar while connected (cleared on room open; no DB read-cursor table).
2. **Light Mode Toggle:** Secondary minimalist light theme persisted in `localStorage` without modifying dark-mode default tokens.
3. **Edit / Delete Own Message:** Soft-delete (`deletedAt`) or content edit restricted to `senderId === userId` with live `message:updated` broadcast.

#### Out of Scope (Hard Exclusions — Strictly Forbidden During Dec 7–13)
- Private / password-protected / invite-only rooms and role-based moderation (admin/kick/ban).
- 1:1 Direct Messages (DMs).
- File, image, audio, or video uploads and link unfurling / OpenGraph scraping.
- Message reactions, emoji pickers, threaded replies, or `@mentions` autocomplete.
- Per-user read receipts ("Seen by 4 people").
- Full-text message search across rooms.
- OAuth (Google/GitHub), email verification, password reset emails, or refresh-token rotation.
- Redis Pub/Sub Socket.io adapter / horizontal multi-node clustering (documented as post-MVP scaling path only).
- WebRTC voice/video calls, browser push notifications, or PWA offline write queues.

---

## 2. Functional Requirements and Core User Flows

### 2.1 User Stories
- **US-1 (Registration & Login):** As a new or returning user, I can register with a username, email, and password—or sign in with my credentials or one-click Demo Account (`Alex` / `Maya`)—so I can enter the chat workspace immediately and keep separate identities across browser tabs.
- **US-2 (Room Discovery & Creation):** As a signed-in user, I see default rooms (`#general`, `#random`, `#engineering`) plus community rooms immediately, and can create a new public room that appears live in every connected user's sidebar.
- **US-3 (Smooth Room Switching):** As a user, clicking another room cleanly switches my chat view, online roster, and typing indicator without showing stale messages or responses from the previous room.
- **US-4 (Real-Time Messaging & Pagination):** As a user, sending a message renders immediately with a `sending` indicator, transitions to `sent` once persisted by the server, appears live to everyone in the room, and lets me scroll upward to load older messages in batches of 30 without losing my scroll position.
- **US-5 (Typing Indicators):** As a user in a room, I see who else in the same room is actively typing, and the indicator disappears promptly when they send, pause typing, switch rooms, or close their tab.
- **US-6 (Room Presence):** As a user, I see the accurate count and list of unique online users currently inside my active room, without duplicates if a user has multiple tabs open.
- **US-7 (Resilient Recovery & Feedback):** As a user on an unstable connection or waking a cold backend, I see clear loading, empty, reconnecting, and failure states—with automatic missed-message recovery on reconnect and manual retry for failed sends.

### 2.2 Step-by-Step Core User Flows

#### Flow A: Registration, Login, Demo Sign-In, and Session Lifecycle
1. Unauthenticated visitor navigates to `/` → routed to `/login` (with link to `/register`).
2. **Option 1 — Register (`/register`):**
   - User submits `username` (3–24 chars, alphanumeric + underscore/hyphen), `email` (valid format), `password` (8–72 chars).
   - Client runs inline validation; on submit disables button and calls `POST /api/auth/register`.
   - Server normalizes `email` and `usernameLower`, validates via Zod, checks uniqueness (`409` with specific field error if email or username exists), hashes password (`bcryptjs`, cost 12), assigns deterministic `avatarColor`, persists `User`, signs HS256 JWT (24h), returns `{ token, user }`.
3. **Option 2 — Login (`/login`):**
   - User submits `email` + `password` → `POST /api/auth/login` → server verifies hash with constant-time compare (`401` generic `"Invalid email or password"` on mismatch) → returns `{ token, user }`.
4. **Option 3 — One-Click Demo Sign-In (`/login`):**
   - Login page displays a compact `"Quick Demo (Multi-Tab Ready)"` section with two buttons: **"Sign in as Alex"** and **"Sign in as Maya"** (shown when `VITE_ENABLE_DEMO_LOGIN !== 'false'`).
   - Clicking either calls `POST /api/auth/demo` with `{ account: 'alex' | 'maya' }` → server looks up seeded `isDemo: true` user and returns `{ token, user }`.
5. **Post-Auth Initialization:**
   - Client saves `{ token }` to `sessionStorage` (`pulsechat_token`) and stores `user` in `useAuthStore`.
   - Client navigates to `/chat`, initializes Socket.io connection with `auth: { token }`, fetches `GET /api/rooms`, and auto-selects `#general` (`rooms.find((r) => r.slug === 'general') ?? rooms[0]`).
6. **Page Reload:**
   - On app boot, if `sessionStorage.getItem('pulsechat_token')` exists, client calls `GET /api/auth/me`.
   - `200` → hydrates `useAuthStore` and connects socket. `401` → clears `sessionStorage`, redirects to `/login` with subtle `"Session expired. Please sign in again."` banner.
7. **Logout:**
   - User clicks Logout → client emits `room:leave` (if in room), calls `socketService.disconnect()`, removes `pulsechat_token` from `sessionStorage`, resets `useChatStore` and `useAuthStore`, redirects to `/login`.

#### Flow B: Creating and Joining Chat Rooms
1. Authenticated user clicks **"+ New Room"** in sidebar → opens accessible modal (`CreateRoomModal`).
2. User enters `name` (2–32 chars, e.g., `Frontend Help`) and optional `description` (0–160 chars). Client previews normalized slug (`#frontend-help`).
3. Submit calls `POST /api/rooms`. Server validates via Zod, generates lowercase URL-safe `slug` (`/[^a-z0-9]+/g -> '-'`), enforces uniqueness (`409` if slug exists), saves `Room`, broadcasts `room:created` to all authenticated sockets, returns `201 { room }`.
4. Creator's client closes modal, inserts room (deduped by `id`), and immediately executes **Flow C (Switch Room)** into the newly created room.
5. All other connected clients receive `room:created`, append the room to their sidebar store (deduped by `id`) without interrupting their currently active room.

#### Flow C: Switching Rooms Smoothly
1. User clicks Room B in sidebar (no-op if Room B is already `activeRoomId`; on mobile, drawer closes immediately).
2. Client increments monotonic `roomSwitchSeq`, aborts any in-flight history `AbortController` from Room A, and sets `activeRoomId = roomB.id`.
3. If user was typing in Room A, client immediately clears local typing timers and emits `typing:stop { roomId: roomA.id }`.
4. Client clears active `typingUsers` display, sets Room B loading state (if `!bucket.initialized`), and emits `room:join { roomId: roomB.id }` with ack callback (if socket is currently connected; otherwise `socketService`'s `connect` listener automatically joins `activeRoomId` once connected).
   - Server atomically removes socket from Room A (updating Room A presence + clearing typing + broadcasting Room A updates), joins Room B, adds socket to Room B presence, broadcasts Room B `presence:room_users` + global `room:presence_count`, and returns `{ ok: true, roomId, onlineUsers, typingUsers }` in ack.
   - **Join Failure Recovery:** If `room:join` ack returns `{ ok: false, error }` while `seq === roomSwitchSeq`: on `RATE_LIMITED`, schedule one automatic retry after `1000ms` (re-checking `seq`); on `NOT_FOUND`, remove the stale room from `rooms` and fall back to `#general`.
5. In parallel, client loads Room B messages with the new `AbortController.signal`:
   - **First visit (`!bucket.initialized`):** Fetch `GET /api/rooms/:roomBId/messages?limit=30`, set canonical `items`, derive `oldestCursor`/`newestCursor` from persisted (`status === 'sent'`) items, and set `hasMoreOlder = res.hasMore`, `initialized = true`.
   - **Re-entry (`bucket.initialized === true`):** Run the unified `syncMissedMessages` path (`GET /api/rooms/:roomBId/messages?afterCursor=<newestCursor>&limit=100`). If `hasMore === false`, merge/dedupe new arrivals without disturbing already-paginated older history or `oldestCursor`. If `hasMore === true` (>100 missed while away) or `!newestCursor`, replace persisted items with a fresh `GET ?limit=30` while preserving any local `failed`/`sending` optimistic bubbles (deduped by `clientMessageId`).
6. When history response arrives, client verifies `seq === currentSeq && activeRoomId === roomB.id` before committing state updates.
7. Message viewport snaps smoothly to bottom and focuses composer (desktop only; avoid auto-opening virtual keyboard on mobile).

#### Flow D: Sending, Receiving, Persisting, and Paginating Messages
1. **Send Path:**
   - User types non-empty text (1–2000 chars after trim) and presses `Enter` (or clicks Send).
   - Client clears typing idle timer and emits `typing:stop` if typing was active.
   - Client generates `clientMessageId = crypto.randomUUID()` and creates optimistic `ClientMessage` `{ id: 'temp_' + clientMessageId, clientMessageId, roomId, sender: { id: me.id, username: me.username, avatarColor: me.avatarColor }, content, createdAt: new Date().toISOString(), cursor: '', status: 'sending' }`, appends to `messagesByRoom[roomId]`, clears textarea, and auto-scrolls to bottom.
   - **Offline Short-Circuit:** If `!socketService.isConnected()`, client does **not** invoke `socket.emit` (preventing hidden Socket.io `sendBuffer` surprise replays); instead it immediately transitions the optimistic bubble to `status: 'failed'` (`errorMessage: 'Offline — click Retry once reconnected'`) with **Retry** / **Dismiss** controls.
   - **Online Emit:** Client emits `message:send { roomId, content, clientMessageId }` with a **10-second ack timeout**.
   - **Server processing:** Validates `socket.data.currentRoomId === roomId`, validates & normalizes `content` via Zod, enforces per-user socket rate limit (`5 msgs / 5s` sliding window), inserts into MongoDB `Message` collection.
     - If MongoDB throws `E11000` (duplicate `(roomId, clientMessageId)`): server fetches existing persisted message and returns `{ ok: true, message }` in `ack` **without** re-emitting `message:new`.
     - On fresh insert: updates `Room.lastMessageAt`, clears sender's server-side typing timer in `roomId`, broadcasts `message:new { message }` to `io.to(roomId)`, and invokes `ack({ ok: true, message })`.
   - **Client reconciliation:**
     - On `ack({ ok: true, message })` OR matching `message:new` (whichever arrives first): removes the optimistic entry matching `clientMessageId`, inserts the canonical `MessageDTO` (`status: 'sent'`), and sorts persisted (`status === 'sent'`) items ascending by `(createdAt, id)` while keeping any remaining local `sending`/`failed` items anchored after them—guaranteeing late-retried messages land in exact canonical order and never corrupt `newestCursor`. Subsequent arrival of the other event sees `id` already present and no-ops.
     - On `ack({ ok: false, error })` or 10s timeout: marks optimistic bubble `status: 'failed'` with `errorMessage`, showing **Retry** (re-emits `message:send` reusing the *exact same* `clientMessageId`!) and **Dismiss** (removes optimistic bubble).
2. **Receive Path (Other Users & Same User's Other Tabs):**
   - `message:new` arrives → client merges into `messagesByRoom[message.roomId]` if neither `id` nor `clientMessageId` exists (keeping sidebar room order stable until `GET /api/rooms` refreshes so rooms never jump under the cursor).
   - If `message.roomId === activeRoomId`: auto-scrolls to bottom *only* if user is already within `120px` of bottom (or if `message.sender.id === currentUser.id`); otherwise keeps scroll steady and shows a floating **"New messages ↓"** pill.
3. **Pagination Path (Load Older History):**
   - At the top of the message list, when `hasMoreOlder === true`, clicking **"Load older messages"** (or scrolling within `40px` of top sentinel with debounce) calls `GET /api/rooms/:roomId/messages?beforeCursor=<oldestCursor>&limit=30`.
   - Client records `prevScrollHeight` and `prevScrollTop` right before prepending returned messages, then restores `scrollTop = newScrollHeight - prevScrollHeight + prevScrollTop` inside `useLayoutEffect` so the reading viewport does not jump.

#### Flow E: Per-Room Typing Indicators
1. On textarea input change (non-empty trimmed value) while socket is connected:
   - If `now - lastTypingEmitAt >= 1500ms` (or `!isCurrentlyTyping`), client emits `typing:start { roomId: activeRoomId }` and sets `isCurrentlyTyping = true`, `lastTypingEmitAt = now`.
   - Client resets a `2000ms` inactivity timer; if it fires without further input, client emits `typing:stop { roomId: activeRoomId }` and sets `isCurrentlyTyping = false`.
2. If textarea becomes empty, loses focus (`onBlur`), message is submitted, or user switches rooms: client immediately clears inactivity timer and emits `typing:stop` if `isCurrentlyTyping === true`.
3. Server tracks active typers in `Map<roomId, Map<userId, { username: string, timer: NodeJS.Timeout }>>`:
   - On `typing:start`: clears existing timer for `(roomId, userId)`, creates a fresh **4000ms** auto-expiry timer that removes `(roomId, userId)` and broadcasts `typing:update`, then broadcasts `typing:update` to `roomId` immediately if user was newly added.
   - On `typing:stop`, `message:send`, `room:leave`, or `disconnect` (when user's last socket in `roomId` leaves): cancels timer, removes entry, and broadcasts `typing:update { roomId, typingUsers }`.
4. Client filters out `currentUser.id` from `typingUsers` and renders in the fixed-height typing bar:
   - `0` users: empty reserved space (no layout shift).
   - `1` user: `"Maya is typing..."` with animated 3-dot pulse.
   - `2` users: `"Alex and Maya are typing..."`.
   - `3+` users: `"Alex, Maya, and N others are typing..."`.

#### Flow F: Online User Presence Inside a Room
1. Server maintains `presenceStore`: `Map<roomId, Map<userId, { user: PresenceUser, sockets: Set<string> }>>`.
2. When socket joins `roomId`: adds `socket.id` to `userId`'s `Set`. If size transitions `0 -> 1`, user is newly online in that room → emits `presence:room_users { roomId, users, count }` to `roomId` and `room:presence_count { roomId, count }` globally. (Even when size transitions `1 -> 2` for a second tab, the joining socket receives the full roster via `room:join` ack.)
3. When socket leaves `roomId` or disconnects: removes `socket.id` from `Set`. Only when `Set.size === 0` is `userId` deleted from the room map and updated roster/count broadcast.
4. UI displays `"N online"` pill in the chat header; clicking opens a lightweight popover listing each online user's avatar badge + username (`"(you)"` suffix for self).

#### Flow G: Loading, Empty, Cold-Start, and Error States
| State | Trigger | UI Behavior |
| :--- | :--- | :--- |
| **Auth / Boot Loading** | App mount checking `/api/auth/me` | Full-screen dark minimal centered spinner (`PulseChat` wordmark). |
| **Render Cold-Start Wakeup** | Initial `/api/rooms` or auth call pending `> 3.0s` | Subtle amber info banner: `"Waking up server (free-tier cold start, ~15–30s)..."` auto-dismissed on response. |
| **Rooms Loading** | Initial `GET /api/rooms` | 4 subtle animated skeleton rows in sidebar. |
| **Messages Loading** | Switching to an unloaded room | 5 alternating left/right message bubble skeletons. |
| **Loading Older History** | Paginating upward | Compact inline spinner at top of message viewport; disables repeat trigger until settled. |
| **Empty Room** | `messages.length === 0 && !loading` | Centered calm state: `#room-name` icon, room description, `"No messages yet. Start the conversation!"` |
| **Socket Disconnected / Reconnecting** | `disconnect` / `connect_error` | Non-blocking amber top strip in chat pane: `"Connection lost — reconnecting..."`; composer warns or queues via retry. Clears with brief green `"Back online"` flash (`2s`) after reconnect + catch-up sync. |
| **Auth Expired Mid-Session** | `401` REST or Socket `AUTH_EXPIRED` | Stops socket reconnect loop, clears `sessionStorage`, redirects to `/login` with error banner. |
| **Message Send Failed / Rate Limited** | Ack error or 10s timeout | Inline red error sub-label below bubble (`"Failed to send"` / `"Rate limit — wait a moment"`) + `Retry` / `Dismiss` buttons. |

---

## 3. System Architecture, Database Schema, and API + Socket Contracts

### 3.1 Repository & Folder Architecture
Single Git repository with **self-contained `client/` and `server/` directories** (zero workspace bundler coupling on Vercel/Render) and a minimal root `package.json` solely for local concurrent startup.

```text
Real-Time-Chat-App/
├── package.json                      # Root convenience scripts ("dev": concurrently client + server)
├── .gitignore
├── README.md                         # Portfolio showcase doc + live links + demo instructions
├── docs/
│   └── PRD.md                        # This document
├── client/
│   ├── package.json                  # React 18, Vite, TS, Tailwind CSS, Zustand, socket.io-client, lucide-react
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── vercel.json                   # SPA fallback rewrite: /* -> /index.html
│   ├── .env.example
│   ├── index.html
│   └── src/
│       ├── main.tsx
│       ├── App.tsx                   # Routes: /login, /register, /chat + AuthGate
│       ├── index.css                 # Tailwind directives + dark theme CSS custom properties
│       ├── types/
│       │   └── contracts.ts          # Exact DTOs & Socket event interfaces mirroring server
│       ├── lib/
│       │   ├── api.ts                # Thin fetch wrapper (Bearer token from sessionStorage, AbortSignal, typed errors)
│       │   ├── socketService.ts      # Singleton Socket.io client, auth wiring, reconnect & room re-join orchestration
│       │   └── formatters.ts         # Timestamps, typing text formatter, relative date dividers
│       ├── stores/
│       │   ├── useAuthStore.ts       # user, token, authStatus, login, register, demoLogin, logout, hydrate
│       │   ├── useSocketStore.ts     # connectionState ('disconnected'|'connecting'|'connected'|'reconnecting'), lastError
│       │   └── useChatStore.ts       # rooms, activeRoomId, messagesByRoom, paginationByRoom, presenceByRoom, typingByRoom, switchRoom, sendMessage
│       ├── pages/
│       │   ├── LoginPage.tsx
│       │   ├── RegisterPage.tsx
│       │   └── ChatPage.tsx
│       └── components/
│           ├── layout/
│           │   ├── Sidebar.tsx       # Brand, connection pill, room list, + New Room, user footer
│           │   ├── MobileDrawer.tsx  # Accessible <768px slide-over wrapper for Sidebar
│           │   └── ConnectionBanner.tsx
│           ├── rooms/
│           │   ├── RoomItem.tsx
│           │   └── CreateRoomModal.tsx
│           └── chat/
│               ├── ChatHeader.tsx    # Room title, description, mobile menu btn, online count + PresencePopover
│               ├── PresencePopover.tsx
│               ├── MessageList.tsx   # Virtual-safe scroll container, Load Older trigger, date grouping, New Messages pill
│               ├── MessageBubble.tsx # Grouped bubble, delivery state icon, Retry/Dismiss
│               ├── TypingIndicator.tsx # Isolated Zustand selector (never re-renders MessageList)
│               └── MessageComposer.tsx # Auto-grow textarea, char counter, typing throttle/debounce hook
└── server/
    ├── package.json                  # Express, Socket.io, Mongoose, Zod, bcryptjs, jsonwebtoken, helmet, cors, express-rate-limit, tsx, vitest, supertest, mongodb-memory-server
    ├── tsconfig.json
    ├── vitest.config.ts
    ├── .env.example
    ├── src/
    │   ├── server.ts                 # HTTP server boot, DB connect, seed check, graceful SIGTERM/SIGINT shutdown
    │   ├── app.ts                    # Express app factory (exported separately for Supertest integration tests!)
    │   ├── config/
    │   │   ├── env.ts                # Zod-validated env parser (fail fast on missing JWT_SECRET / MONGODB_URI)
    │   │   └── db.ts                 # Mongoose connect/disconnect helpers
    │   ├── types/
    │   │   ├── contracts.ts          # Canonical DTOs & Socket typed event maps
    │   │   └── express.d.ts          # Augments req.user
    │   ├── models/
    │   │   ├── User.ts
    │   │   ├── Room.ts
    │   │   └── Message.ts
    │   ├── middleware/
    │   │   ├── auth.ts               # REST Bearer JWT guard
    │   │   ├── validate.ts           # Zod request body/query validator
    │   │   ├── rateLimiter.ts        # express-rate-limit profiles
    │   │   └── errorHandler.ts       # Canonical error envelope + Mongoose/Zod error mapping
    │   ├── services/
    │   │   ├── authService.ts        # Register, login, demo login, JWT sign/verify, User DTO mapper
    │   │   ├── roomService.ts        # List rooms, create room, slugify, ensure room exists
    │   │   ├── messageService.ts     # Persist message (with E11000 idempotency), cursor pagination, backfill
    │   │   └── seedService.ts        # Idempotent startup seeding (demo users + 3 default rooms + starter messages)
    │   ├── controllers/
    │   │   ├── healthController.ts
    │   │   ├── authController.ts
    │   │   ├── roomController.ts
    │   │   └── messageController.ts
    │   ├── routes/
    │   │   ├── index.ts
    │   │   ├── authRoutes.ts
    │   │   └── roomRoutes.ts
    │   └── sockets/
    │       ├── index.ts              # Socket.io server factory (exported for tests!), CORS, auth middleware, listener wiring
    │       ├── socketAuth.ts         # Handshake JWT verifier
    │       ├── presenceStore.ts      # In-memory Map<roomId, Map<userId, { user, sockets: Set<string> }>>
    │       ├── typingStore.ts        # In-memory Map<roomId, Map<userId, { username, timer }>> with 4s TTL
    │       ├── socketRateLimiter.ts  # Per-user in-memory sliding-window limiter (messages, typing, joins)
    │       └── handlers.ts           # room:join, room:leave, message:send, typing:start, typing:stop, disconnect
    └── tests/
        ├── setup.ts                  # mongodb-memory-server lifecycle + safety guard
        ├── auth.test.ts
        ├── rooms.test.ts
        └── realtime.test.ts          # Socket auth, room isolation, E11000 dedupe, cursor sync, presence, typing TTL, rate limit
```

### 3.2 Clean Express & Socket Layering Principle
- **Controllers** parse validated HTTP input and send HTTP status + JSON only—zero Mongoose queries inside controllers.
- **Services** own all business rules and MongoDB access (`authService`, `roomService`, `messageService`) so REST endpoints and Socket.io handlers share the exact same validation, sanitization, and DTO serialization logic.
- **`app.ts` and `sockets/index.ts` are pure factories** decoupled from `server.listen()`, making Sprint 7 Supertest + `socket.io-client` integration testing trivial on an ephemeral port (`0`).

### 3.3 React State Management Strategy (Zustand Slices)
Why Zustand: Socket.io listeners live outside React's render cycle in `socketService.ts`. Reading/mutating via `useChatStore.getState()` eliminates stale closures completely, while fine-grained selectors (`useChatStore((s) => s.typingByRoom[activeRoomId])`) ensure typing updates **never** re-render `MessageList`.

```typescript
// useAuthStore
interface AuthState {
  user: UserDTO | null;
  token: string | null;
  status: 'idle' | 'hydrating' | 'authenticated' | 'unauthenticated';
  authBanner: string | null;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<void>;
  demoLogin: (account: 'alex' | 'maya') => Promise<void>;
  logout: (reasonBanner?: string) => void;
}

// useSocketStore
interface SocketState {
  status: 'disconnected' | 'connecting' | 'connected' | 'reconnecting';
  hasConnectedOnce: boolean;
  lastDisconnectReason: string | null;
  setStatus: (status: SocketState['status'], reason?: string | null) => void;
}

// useChatStore
interface RoomMessageBucket {
  items: ClientMessage[];       // Ascending chronological order; capped at 300 in memory
  oldestCursor: string | null;
  newestCursor: string | null;
  hasMoreOlder: boolean;
  loadingInitial: boolean;
  loadingOlder: boolean;
  initialized: boolean;
}

interface ChatState {
  rooms: RoomDTO[];
  roomsLoading: boolean;
  activeRoomId: string | null;
  roomSwitchSeq: number;        // Monotonic guard against rapid room-switch races
  messagesByRoom: Record<string, RoomMessageBucket>;
  presenceByRoom: Record<string, PresenceUser[]>;
  onlineCountByRoom: Record<string, number>;
  typingByRoom: Record<string, TypingUser[]>;
  // Actions: fetchRooms, createRoom, switchRoom, loadOlderMessages, syncMissedMessages,
  // sendMessage, retryMessage, dismissFailedMessage, receiveMessage, reconcileAck,
  // setRoomPresence, setRoomOnlineCount, setRoomTyping, appendRoom, reset
}
```

### 3.4 Exact MongoDB Collection Schemas & Indexes

#### Collection 1: `users` (`User`)
| Field | Mongoose Type | Constraints & Defaults | Notes |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Auto-generated | Primary key |
| `username` | `String` | `required`, `trim`, `minlength: 3`, `maxlength: 24`, regex `/^[a-zA-Z0-9_-]+$/` | Display handle |
| `usernameLower` | `String` | `required`, `lowercase`, `unique` | Enforces case-insensitive uniqueness without collation quirks |
| `email` | `String` | `required`, `trim`, `lowercase`, `unique` | Login identifier |
| `passwordHash` | `String` | `required`, `select: false` | `bcryptjs` hash (cost 12) |
| `avatarColor` | `String` | `required`, enum of 8 WCAG-verified dark-theme badge hexes | Deterministic from `usernameLower` hash |
| `isDemo` | `Boolean` | `default: false` | Identifies seeded demo accounts (`alex`, `maya`) |
| `createdAt` | `Date` | Mongoose `timestamps: true` | Audit |
| `updatedAt` | `Date` | Mongoose `timestamps: true` | Audit |

**Indexes on `users`:**
- `{ email: 1 }` — `unique: true`
- `{ usernameLower: 1 }` — `unique: true`

#### Collection 2: `rooms` (`Room`)
| Field | Mongoose Type | Constraints & Defaults | Notes |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Auto-generated | Primary key |
| `name` | `String` | `required`, `trim`, `minlength: 2`, `maxlength: 32` | Human-readable label (e.g., `General`) |
| `slug` | `String` | `required`, `lowercase`, `trim`, `unique`, regex `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` | Displayed as `#general` |
| `description` | `String` | `trim`, `maxlength: 160`, `default: ''` | Subtitle in chat header |
| `createdBy` | `ObjectId` | `ref: 'User'`, `required` | Creator reference |
| `isDefault` | `Boolean` | `default: false` | Marks seeded starter channels |
| `sortOrder` | `Number` | `default: 100` | Pins `#general` (`1`), `#random` (`2`), `#engineering` (`3`) in fixed order; user rooms use `100` |
| `lastMessageAt` | `Date` | `default: null` | Updated on message persist to order user-created rooms (`sortOrder: 100`) on `GET /api/rooms` |
| `createdAt` | `Date` | Mongoose `timestamps: true` | Audit |
| `updatedAt` | `Date` | Mongoose `timestamps: true` | Audit |

**Indexes on `rooms`:**
- `{ slug: 1 }` — `unique: true`
- `{ sortOrder: 1, lastMessageAt: -1, createdAt: 1 }` — keeps `#general`, `#random`, `#engineering` pinned `1, 2, 3` regardless of message activity while sorting user-created rooms by most recent activity on `GET /api/rooms`.

#### Collection 3: `messages` (`Message`)
| Field | Mongoose Type | Constraints & Defaults | Notes |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Auto-generated | Tie-breaker in composite cursor |
| `roomId` | `ObjectId` | `ref: 'Room'`, `required` | Strict room scoping |
| `senderId` | `ObjectId` | `ref: 'User'`, `required` | Relational reference |
| `senderSnapshot` | `Object` | `{ username: String (req), avatarColor: String (req) }` | Denormalized snapshot eliminates `.populate()` on hot broadcasts & history reads |
| `content` | `String` | `required`, `minlength: 1`, `maxlength: 2000` | Plain text, trimmed, control chars stripped |
| `clientMessageId` | `String` | `required`, `trim`, `maxlength: 64` | Client UUIDv4 (or deterministic seed ID) for strict idempotency |
| `createdAt` | `Date` | `default: Date.now`, `immutable: true` | Canonical server timestamp |

**Indexes on `messages`:**
- `{ roomId: 1, createdAt: -1, _id: -1 }` — compound index powering initial load, `beforeCursor` history pagination, and `afterCursor` reconnect backfill in `O(log n)`.
- `{ roomId: 1, clientMessageId: 1 }` — **`unique: true`** — database-level guarantee that network retries or race conditions can never persist duplicate messages.

> **Cursor Encoding Format:** Every `MessageDTO` includes or derives `cursor = "${createdAt}|${_id}"` (ISO-8601 UTC millisecond string + pipe + 24-hex ObjectId).
> - `beforeCursor` query: `{ roomId, $or: [{ createdAt: { $lt: ts } }, { createdAt: ts, _id: { $lt: oid } }] }` sorted `{ createdAt: -1, _id: -1 }`, limited to `limit + 1` (to compute `hasMore`), then reversed to ascending order for the client.
> - `afterCursor` query: `{ roomId, $or: [{ createdAt: { $gt: ts } }, { createdAt: ts, _id: { $gt: oid } }] }` sorted `{ createdAt: 1, _id: 1 }`, limited to `limit + 1`.

### 3.5 REST API Contract Catalog

**Standard Error Envelope (All 4xx / 5xx responses):**
```json
{
  "error": {
    "code": "VALIDATION_ERROR | AUTH_REQUIRED | AUTH_INVALID | CONFLICT | NOT_FOUND | RATE_LIMITED | INTERNAL_ERROR",
    "message": "Human-readable explanation",
    "details": { "fieldName": ["Specific validation error"] }
  }
}
```

**Canonical DTOs:**
```typescript
interface UserDTO {
  id: string;
  username: string;
  email: string;
  avatarColor: string;
  isDemo: boolean;
}

interface RoomDTO {
  id: string;
  name: string;
  slug: string;
  description: string;
  isDefault: boolean;
  onlineCount: number;
  lastMessageAt: string | null;
  createdAt: string;
}

interface MessageDTO {
  id: string;
  roomId: string;
  clientMessageId: string;
  sender: {
    id: string;
    username: string;
    avatarColor: string;
  };
  content: string;
  createdAt: string;   // ISO-8601 UTC
  cursor: string;      // "${createdAt}|${id}"
}

// Client-only extension stored in useChatStore (never sent on the wire)
interface ClientMessage extends MessageDTO {
  status: 'sending' | 'sent' | 'failed';
  errorMessage?: string;
}

interface PresenceUser {
  id: string;
  username: string;
  avatarColor: string;
}

interface TypingUser {
  id: string;
  username: string;
}
```

| Method & Endpoint | Auth | Request Body / Query | Success Response | Error Codes |
| :--- | :--- | :--- | :--- | :--- |
| `GET /api/health` | Public | None | `200` `{ status: "ok", db: "connected", uptimeSec: number }` | `503` `{ status: "degraded", db: "disconnected" }` |
| `POST /api/auth/register` | Public | `{ username: string, email: string, password: string }` | `201` `{ token: string, user: UserDTO }` | `400` Validation, `409` Email/Username taken, `429` Rate limit |
| `POST /api/auth/login` | Public | `{ email: string, password: string }` | `200` `{ token: string, user: UserDTO }` | `400` Validation, `401` Invalid credentials, `429` Rate limit |
| `POST /api/auth/demo` | Public | `{ account: "alex" \| "maya" }` | `200` `{ token: string, user: UserDTO }` | `400` Invalid account, `403` Demo disabled, `429` Rate limit |
| `GET /api/auth/me` | Bearer | None | `200` `{ user: UserDTO }` | `401` Missing/Invalid/Expired JWT |
| `GET /api/rooms` | Bearer | None | `200` `{ rooms: RoomDTO[] }` | `401` Auth |
| `POST /api/rooms` | Bearer | `{ name: string, description?: string }` | `201` `{ room: RoomDTO }` (also broadcasts `room:created`) | `400` Validation, `401` Auth, `409` Slug exists, `429` Rate limit |
| `GET /api/rooms/:roomId/messages` | Bearer | Query: `limit?: number` (default `30`, max `100`), mutually exclusive `beforeCursor?: string` OR `afterCursor?: string` | `200` `{ messages: MessageDTO[], hasMore: boolean, nextCursor: string \| null }` (`messages` always sorted ascending oldest→newest) | `400` Bad `roomId`/cursor/both cursors set, `401` Auth, `404` Room not found |

> **`nextCursor` & Client Cursor Semantics (Locked):**
> - **Initial load & `beforeCursor` (backward history):** `nextCursor = hasMore ? messages[0].cursor : null` (oldest returned item for the next `beforeCursor` call; strictly `null` when `hasMore === false`).
> - **`afterCursor` (forward backfill):** `nextCursor = hasMore ? messages[messages.length - 1].cursor : null` (newest returned item if >`limit` missed; strictly `null` when `hasMore === false`).
> - **Client invariant:** `useChatStore` derives `bucket.oldestCursor` and `bucket.newestCursor` exclusively from persisted (`status === 'sent'`) items (`persisted[0]?.cursor ?? null` and `persisted[persisted.length - 1]?.cursor ?? null`), so optimistic `sending`/`failed` items can never corrupt pagination or backfill cursors.

### 3.6 Socket.io Handshake & Event Contract Catalog

#### Handshake Authentication (`server/src/sockets/socketAuth.ts`)
1. Client connects with:
   ```typescript
   io(VITE_SOCKET_URL, {
     auth: { token: sessionStorage.getItem('pulsechat_token') },
     transports: ['websocket', 'polling'],
     reconnection: true,
     reconnectionDelay: 1000,
     reconnectionDelayMax: 10000,
     reconnectionAttempts: Infinity,
   });
   ```
2. Server `io.use` middleware extracts `socket.handshake.auth?.token`.
   - Missing → `next(new Error('AUTH_REQUIRED'))`.
   - Expired (`TokenExpiredError`) → `next(new Error('AUTH_EXPIRED'))`.
   - Invalid signature/malformed → `next(new Error('AUTH_INVALID'))`.
   - Valid JWT → verifies user still exists in MongoDB (`User.findById(payload.sub).select('username avatarColor').lean()`), rejects with `AUTH_INVALID` if missing, otherwise binds `socket.data.user = { id, username, avatarColor }` and `socket.data.currentRoomId = null`, calls `next()`.

#### Client → Server Events
| Event | Payload | Acknowledgment Callback Response | Server Behavior & Side Effects |
| :--- | :--- | :--- | :--- |
| `room:join` | `{ roomId: string }` | `{ ok: true, roomId: string, onlineUsers: PresenceUser[], typingUsers: TypingUser[] }` or `{ ok: false, error: { code, message } }` | Rate-limited (`20 events / 10s` sliding window). Validates room exists. Atomically leaves `socket.data.currentRoomId` (if different), updates old room presence + typing, joins `roomId`, updates `presenceStore`, broadcasts `presence:room_users` & `room:presence_count`. |
| `room:leave` | `{ roomId: string }` | Optional `{ ok: true }` | Leaves Socket.io room if matches `currentRoomId`, clears `socket.data.currentRoomId`, removes socket from `presenceStore`, clears typing if user's last socket in room, broadcasts updates. |
| `message:send` | `{ roomId: string, content: string, clientMessageId: string }` | `{ ok: true, message: MessageDTO }` or `{ ok: false, error: { code, message } }` | Rate-limited (`5 msgs / 5s` sliding window per user). Verifies `socket.data.currentRoomId === roomId`. Validates `content` (trimmed, sanitized, 1–2000 chars) & `clientMessageId` (1–64 chars). Persists to MongoDB; catches `E11000` and returns existing canonical `MessageDTO` without re-broadcasting. On fresh insert: updates `Room.lastMessageAt`, clears sender typing in `roomId`, broadcasts `message:new` to `io.to(roomId)`, invokes `ack`. |
| `typing:start` | `{ roomId: string }` | None (fire-and-forget) | Ignored if `socket.data.currentRoomId !== roomId` or over rate limit (`2 events / 1s` sliding window). Sets/resets 4000ms server TTL timer for `(roomId, userId)`; emits `typing:update` to `roomId` when active set changes. |
| `typing:stop` | `{ roomId: string }` | None (fire-and-forget) | Clears timer & removes `(roomId, userId)` from `typingStore`; emits `typing:update` to `roomId` if present. |

#### Server → Client Events
| Event | Target Scope | Payload | Client Handling |
| :--- | :--- | :--- | :--- |
| `message:new` | `io.to(roomId)` | `{ message: MessageDTO }` | Dedupe by `id` and `clientMessageId`. Reconcile optimistic bubble if present; otherwise append to `messagesByRoom[message.roomId]` in canonical `(createdAt, id)` order (sidebar room order remains stable until `GET /api/rooms`). |
| `presence:room_users` | `io.to(roomId)` | `{ roomId: string, users: PresenceUser[], count: number }` | Updates `presenceByRoom[roomId]` and `onlineCountByRoom[roomId]`. |
| `room:presence_count` | `io.emit` (all authed sockets) | `{ roomId: string, count: number }` | Updates `onlineCountByRoom[roomId]` so sidebar counts stay live for non-active rooms. |
| `typing:update` | `io.to(roomId)` | `{ roomId: string, typingUsers: TypingUser[] }` | Replaces `typingByRoom[roomId]` with canonical server array (stateless on client—immune to dropped events). |
| `room:created` | `io.emit` (all authed sockets) | `{ room: RoomDTO }` | Appends room to `useChatStore.rooms` if `room.id` not already present. |
| `error:event` | Single `socket` | `{ code: string, message: string }` | Logs warning / surfaces non-intrusive toast if relevant (e.g., join rate-limit). |

---

## 4. Critical Edge Cases, Security, and Performance Guardrails

### 4.1 Real-Time Edge Cases & Exact Mitigations

1. **Automatic Reconnection & Missed-Message Sync**
   - **Failure mode:** Wi-Fi blip, laptop sleep, or Render proxy idle reset drops the socket for 5–60 seconds; messages sent while offline vanish from the user's screen.
   - **Mitigation:**
     - `socketService.ts` listens for `connect_error`: if `err.message === 'AUTH_EXPIRED' || err.message === 'AUTH_INVALID'`, **immediately stop reconnecting**, clear `sessionStorage`, and trigger `useAuthStore.getState().logout('Session expired. Please sign in again.')` (prevents infinite auth-error retry storms).
     - On `disconnect`, set `useSocketStore.status = 'reconnecting'`.
     - On **every** `connect` event (both initial connect—eliminating first-boot timing races—and subsequent reconnects):
       1. If `activeRoomId` is set, immediately emit `room:join` for `activeRoomId` to bind/restore server room membership, presence, and typing state.
     - Additionally, on **reconnect** (`hasConnectedOnce === true`):
       2. Call `GET /api/rooms` to pick up any rooms created while offline.
       3. Run `syncMissedMessages(activeRoomId)`: if `newestCursor` exists, call `GET /api/rooms/:activeRoomId/messages?afterCursor=<newestCursor>&limit=100` and merge/dedupe by `id`/`clientMessageId`.
       4. If `hasMore === true` (user missed >100 messages), replace persisted items with a fresh latest-30 fetch (`GET /api/rooms/:activeRoomId/messages?limit=30`) while **preserving any local `failed`/`sending` optimistic bubbles** not already present in the fresh 30 (re-appending them after the persisted list so unsent input is never lost).

2. **Duplicate Message Prevention (3-Layer Defense)**
   - **Failure mode:** Client emits `message:send`, server saves it, ack drops before reaching client; user clicks Retry (or reconnect replays), creating duplicate rows in MongoDB and duplicate bubbles in UI.
   - **Mitigation:**
     - **Layer 1 (MongoDB):** Unique compound index `{ roomId: 1, clientMessageId: 1 }` makes duplicate persistence physically impossible.
     - **Layer 2 (Server):** `messageService.createMessage` catches Mongo error code `11000`, queries `Message.findOne({ roomId, clientMessageId })`, and returns `{ message, isDuplicate: true }`. Socket handler returns `ack({ ok: true, message })` and **skips** `io.to(roomId).emit('message:new', ...)` when `isDuplicate === true`.
     - **Layer 3 (Client):** `useChatStore` deduplicates against both `id` and `clientMessageId`. When reconciling `temp_<uuid>` (including a late Retry whose canonical server `createdAt` is newer than intervening messages), it removes the temp entry, inserts the canonical `MessageDTO` (`status: 'sent'`), and sorts persisted items ascending by `(createdAt, id)` with any remaining local `sending`/`failed` items anchored after them.

3. **Stale / Ghost Typing Indicators**
   - **Failure mode:** User starts typing and abruptly closes their browser tab, loses Wi-Fi, submits a message, or jumps to another room—leaving `"Alex is typing..."` stuck forever for other users.
   - **Mitigation:**
     - **Client:** Throttle `typing:start` (1500ms), idle debounce `typing:stop` (2000ms), immediate `typing:stop` on send, input clear, blur, and room switch.
     - **Server (Authoritative):** Every `typing:start` sets/refreshes a **4000ms `setTimeout`** in `typingStore`. The server forcibly clears the user's typing entry and emits canonical `typing:update` on: (a) 4000ms timer expiry, (b) `typing:stop`, (c) `message:send`, (d) `room:leave` / switching rooms via `room:join`, and (e) `disconnect`.
     - **Snapshot Protocol:** Broadcasting the full `typingUsers[]` array per room guarantees clients can never drift out of sync even if an intermediate packet is dropped.

4. **Race Conditions When Rapidly Switching Rooms**
   - **Failure mode:** User clicks `#general` → `#random` → `#engineering` within 300ms. Slow HTTP response from `#general` resolves after `#engineering` and overwrites `#engineering`'s messages; or a socket remains joined to 3 rooms simultaneously; or a rate-limited `room:join` silently desyncs client `activeRoomId` from server `currentRoomId`.
   - **Mitigation:**
     - **Client:** Maintain an `AbortController` per active room fetch (aborted on every new `switchRoom` call) PLUS a monotonic `roomSwitchSeq` counter. Both the HTTP history handler and the `room:join` ack handler verify `seq === useChatStore.getState().roomSwitchSeq && targetRoomId === useChatStore.getState().activeRoomId` before updating active room UI state.
     - **Join Failure Recovery:** If `room:join` ack returns `{ ok: false, error }` for the active `roomSwitchSeq`, `RATE_LIMITED` triggers a single delayed retry (`1000ms`), and `NOT_FOUND` prunes the room and falls back to `#general`—preventing silent client/server room desync.
     - **Client Bucket Isolation:** Every real-time event (`message:new`, `typing:update`, `presence:room_users`) is strictly keyed by `payload.roomId`, never blindly pushed to `activeRoomId`.
     - **Server Single-Room Enforcement:** Each socket stores `socket.data.currentRoomId`. `room:join` always leaves `currentRoomId` before joining the new room so one socket can never belong to two rooms at once.

5. **Multi-Tab Same-User Presence**
   - **Failure mode:** Alex opens 2 tabs in `#general` and closes Tab 1; naive `Set<userId>` removes Alex from the online list even though Tab 2 is still connected.
   - **Mitigation:** `presenceStore` maps `roomId -> userId -> { user, sockets: Set<socketId> }`. A user is added on `0 -> 1` sockets and removed only on `1 -> 0` sockets.

### 4.2 Security Guardrails
- **XSS Prevention:**
  - All messages and room fields are strict **plain text**. React escapes all text nodes automatically; `dangerouslySetInnerHTML` is strictly forbidden across the codebase.
  - Server-side input normalizer trims whitespace, rejects empty strings, strips ASCII control characters `[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]` (preserving `\n` in messages), and collapses excessive consecutive blank lines (`> 3` newlines). Do **not** HTML-entity-encode into MongoDB (avoids `&amp;` double-escaping corruption in React text nodes).
  - Express attaches `helmet()` with strict `Content-Security-Policy` (`defaultSrc: ["'none'"]` on API server) and `X-Content-Type-Options: nosniff`.
- **Rate Limiting (Anti-Spam & Anti-Brute-Force):**
  - **REST (`express-rate-limit`):**
    - `POST /api/auth/register` & `POST /api/auth/login`: `15 requests / 15 min` per IP.
    - `POST /api/auth/demo`: `30 requests / 15 min` per IP.
    - `POST /api/rooms`: `5 requests / 10 min` per IP (and per `req.user.id`).
    - All other `/api/*`: `120 requests / 1 min` per IP.
    - Set `app.set('trust proxy', 1)` in production so Render's reverse proxy forwards real client IPs accurately.
  - **Socket.io (`socketRateLimiter.ts` in-memory sliding-window limiter per `userId`):**
    - `message:send`: Strict sliding window of **`5 messages / 5000ms`** per `userId` (bursting 7 messages in 2 seconds allows the first 5 and rejects the 6th & 7th deterministically with `ack({ ok: false, error: { code: 'RATE_LIMITED', message: 'You are sending messages too fast. Please wait a second.' } })`).
    - `typing:start`: Sliding window of **`2 events / 1000ms`** per `userId` (excess silently dropped).
    - `room:join`: Sliding window of **`20 events / 10000ms`** per `userId` (allows rapid human room switching including 10-click QA while blocking bot join floods; excess returns `RATE_LIMITED` ack).
    - Periodic sweep (every 5 min, with `.unref()` / explicit `stopCleanup()` for clean test teardown) deletes idle buckets older than 10 min to guarantee zero memory growth.
- **Password Hashing:** `bcryptjs` (pure JS, zero native build errors on Windows or Linux) with **salt rounds = 12**, password length enforced `8–72` chars (respecting bcrypt's 72-byte input ceiling). `passwordHash` carries `select: false` on Mongoose schema and is never included in `UserDTO`.
- **JWT Storage, Expiration & Upgrade Path:**
  - Signed with `HS256`, `JWT_SECRET` enforced `>= 32` characters at startup by `env.ts`, `expiresIn: '24h'`, minimal claims `{ sub: user.id }`.
  - Stored in **`sessionStorage`** for tab-isolated multi-account testing and automatic tab-close cleanup.
  - **Explicit Security Trade-Off & Post-MVP Path:** Because `sessionStorage` is readable by same-origin JavaScript if XSS were ever introduced, defense-in-depth relies on zero raw HTML rendering, zero third-party inline scripts, strict input validation, and Helmet headers. Post-MVP upgrade when moving onto a single custom apex domain (`app.example.com` + `api.example.com`): migrate to a `15m` in-memory access token + `HttpOnly; Secure; SameSite=Lax` refresh cookie.
- **CORS Configuration:**
  - `CLIENT_ORIGIN` env var parsed as comma-separated allowlist (e.g., `http://localhost:5173` locally; `https://pulsechat.vercel.app` in prod). Wildcard `*` is rejected by `env.ts` in production.
  - Identical `origin` allowlist applied to both Express `cors({ origin, methods: ['GET', 'POST', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Authorization'] })` and Socket.io `cors` config.

### 4.3 Performance & Memory Guardrails
- **Payload Size Caps:** `express.json({ limit: '16kb' })` and Socket.io `maxHttpBufferSize: 16 * 1024`.
- **React Render Isolation:** `TypingIndicator`, `PresencePopover`, `Sidebar`, and `MessageList` subscribe to separate Zustand slices using shallow equality. Typing events re-render *only* the `24px` typing bar.
- **Client Memory Bound:** Cap `messagesByRoom[roomId].items` in memory at **300 messages** (trim oldest when live stream exceeds cap while keeping `hasMoreOlder = true`), preventing DOM bloat in long sessions.
- **Mongoose Lean Reads:** Use `.lean()` on all read-only queries (`GET /api/rooms`, `GET /api/rooms/:id/messages`, socket auth check) to avoid Mongoose document hydration overhead.
- **Server Timer Cleanup:** Every `setTimeout` created in `typingStore` is cleared on stop/disconnect/shutdown (`clearAll()` on `SIGTERM`) so tests and production servers shut down cleanly with zero open handles.

---

## 5. UI/UX and Responsiveness Specification

### 5.1 Visual Direction: Crisp Minimalist Dark Mode (Default)
High-contrast dark-slate studio aesthetic with restrained teal accents nodding to the MERN card palette—clean surfaces, generous negative space, crisp hairline borders, zero neon glow clutter.

#### Calibrated Color Palette (All Text Verified WCAG AA ≥ 4.5:1)
| Token | Hex | Usage | Verified Contrast |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#0B0F17` | Main chat viewport background | — |
| `--bg-sidebar` | `#111827` | Left sidebar, top bar, composer bar | — |
| `--bg-surface` | `#1A2234` | Incoming message bubbles, inputs, modals, popovers | — |
| `--bg-hover` | `#232E45` | Sidebar item hover, secondary button hover | — |
| `--border-subtle` | `#263147` | 1px hairlines separating panes, header, composer | — |
| `--text-primary` | `#F8FAFC` | Primary copy, message text, room titles | `18.0:1` on canvas / `15.0:1` on surface |
| `--text-secondary` | `#94A3B8` | Descriptions, timestamps, labels, typing text | `7.3:1` on canvas / `6.1:1` on surface |
| `--text-muted` | `#8B9BB4` | Input placeholders, helper hints | `5.6:1` on surface |
| `--accent-bubble` | `#0D6B63` | Own message bubble & primary CTA button fill | White `#FFFFFF` text = `6.36:1` |
| `--accent-bubble-hover` | `#0F766E` | Primary CTA hover | White `#FFFFFF` text = `5.50:1` |
| `--accent-bubble-meta` | `#CCFBF1` | Timestamp & check icon inside own bubble | `5.58:1` on `#0D6B63` |
| `--accent-bright` | `#2DD4BF` | Active `#` icon, focus rings, brand mark, links | `10.2:1` on sidebar |
| `--status-online` | `#22C55E` | Online dot indicator | — |
| `--status-warn` | `#F59E0B` | Reconnecting / cold-start banner accent | — |
| `--status-error` | `#F87171` | Error text, failed send label | `7.5:1` on canvas |

**Typography:**
- Primary UI & Messages: `'Inter', system-ui, -apple-system, sans-serif` (`14px` / `1.5` line-height for messages; `16px` semibold for room headers; `13px` medium for sidebar items).
- Timestamps & Counters: `font-variant-numeric: tabular-nums` (`11px`) so clocks never jitter horizontally.

### 5.2 Layout Blueprint

#### Desktop (`>= 768px`) — Full Viewport (`h-dvh overflow-hidden flex`)
```text
┌─────────────────────────┬───────────────────────────────────────────────────┐
│ PulseChat     ● Online  │ # general   Team-wide updates     [● 2 online ▾]  │
├─────────────────────────┼───────────────────────────────────────────────────┤
│ CHANNELS       [+ New]  │ [Connection / Cold-Start Banner when active]      │
│                         │                                                   │
│ ▌# general          2   │            [ Load older messages ]                │
│  # random           1   │                                                   │
│  # engineering      0   │  [A] Alex  14:02                                  │
│  # frontend-help    0   │      ┌────────────────────────────────────┐       │
│                         │      │ Hey! Socket sync is working great. │       │
│                         │      └────────────────────────────────────┘       │
│                         │                                                   │
│                         │       ┌──────────────────────────────────┐        │
│                         │       │ Awesome — testing reconnect now! │ 14:03✓ │
│                         │       └──────────────────────────────────┘        │
│                         │                                                   │
│                         ├───────────────────────────────────────────────────┤
│                         │ ●●● Alex is typing...            (fixed 24px bar) │
├─────────────────────────┼───────────────────────────────────────────────────┤
│ [M] Maya       [Logout] │ [ Message #general...                    ] [Send] │
└─────────────────────────┴───────────────────────────────────────────────────┘
```

#### Component Specifications
1. **Room Sidebar (`260px` desktop fixed width):**
   - Top bar: `PulseChat` logo + real-time socket status dot (`Online` green / `Connecting...` amber / `Offline` red).
   - Scrollable channel list: `#slug`, subtle left accent bar (`3px` `#2DD4BF`) on active room, right-aligned live `onlineCount` badge (hidden when `0` to keep visual noise minimal).
   - `"+ New Room"` button at top of channel section.
   - Bottom pinned user card: deterministic circular initials avatar (`32px`), `username`, and icon+tooltip `Logout` button (`min 40x40px` target).
2. **Active Chat Window (`flex-1 flex flex-col min-w-0`):**
   - **Header (`56px` height):** Mobile drawer trigger (`< 768px` only), `#room-slug`, truncated `description`, clickable `"● N online"` pill toggling `PresencePopover` (positioned right-aligned, max-height `280px` scrollable list of online users).
   - **Message List (`flex-1 overflow-y-auto px-4 py-4`):**
     - Date dividers (`Today`, `Yesterday`, `Dec 7, 2026`).
     - Consecutive messages from the same sender within **3 minutes** collapse avatar/username header (`mt-1` tight spacing vs `mt-4` between groups).
     - Preserves newlines (`whitespace-pre-wrap break-words`).
     - Own messages right-aligned (`max-w-[75%]`, `#0D6B63` bg, rounded corners `rounded-2xl rounded-br-sm`), others left-aligned (`max-w-[75%]`, `#1A2234` bg, `rounded-2xl rounded-bl-sm`).
     - Delivery icons on own messages: `sending` (`Clock` subtle pulse), `sent` (`Check` icon), `failed` (`AlertCircle` red + `"Retry"` & `"Dismiss"` inline buttons).
     - Floating **"New messages ↓"** button anchored above composer when scrolled up >120px and a new message arrives.
   - **Typing Indicator Bar (fixed `h-6 px-4` directly above composer):**
     - Always occupies `24px` height so toggling typing status **never** causes message-list scroll jitter.
   - **Message Composer (`border-t` sticky bottom):**
     - Auto-growing `<textarea>` (`1` to `4` rows max, then internal scroll).
     - `Enter` sends; `Shift + Enter` inserts newline.
     - Character counter (`1840 / 2000`) fades in only when length `>= 1600` (turns red if `> 2000`, disabling Send).
     - Send button disabled only when input is blank or `> 2000` chars. If the user submits while the socket is disconnected, the composer stays usable and `sendMessage` immediately records a `failed` bubble (`"Offline — click Retry once reconnected"`) without touching Socket.io's internal `sendBuffer`, giving explicit user-controlled Retry once online.

#### Mobile Responsive Behavior (`< 768px`)
- Single-column layout (`h-dvh w-full`) showing only the Active Chat Window by default.
- Header shows a `44×44px` menu icon button (`aria-label="Open channels menu"`) opening `MobileDrawer` from the left (`w-[280px] max-w-[85vw]`) with dimmed backdrop (`bg-black/60`).
- Selecting any room, clicking the backdrop, or pressing `Escape` closes the drawer cleanly.
- Own/other bubble `max-w-[85%]` on small screens for comfortable reading width.

### 5.3 Keyboard Navigation & Accessibility Essentials
- **Semantic Landmarks:** `<aside aria-label="Chat rooms">`, `<main>`, `<header>`, `<form>` for composer.
- **ARIA Live Regions:**
  - Message stream container: `role="log" aria-live="polite" aria-relevant="additions"` (announces incoming messages politely without interrupting screen readers).
  - Typing bar: `aria-live="polite" aria-atomic="true"`.
  - Connection banner: `role="status"`.
- **Focus Management:**
  - Visible focus ring on all interactive controls: `focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2`.
  - `CreateRoomModal` and `MobileDrawer` use `role="dialog" aria-modal="true"`, trap/move focus on open, close on `Escape`, and return focus to their trigger button on close.
  - All icon-only buttons carry explicit `aria-label`. Minimum touch target `44×44px` on mobile interactive controls.

---

## 6. Seven-Day Vibe Coding Sprint Plan (Dec 7 – Dec 13, 2026)

Every sprint is strictly budgeted to **3 hours** and ends with a **working, verifiable vertical slice**. Never start the next day's sprint if the previous day's DoD checklist is red.

> **Verification & Testing Cadence (Locked — Incremental TDD):** Vitest (`mongodb-memory-server` on server + Testing Library/Vitest on client) is stood up in **Sprint 1** and tests are written test-first inside **every sprint (Sprints 1–6)** alongside each vertical slice. **Sprint 7** focuses on full end-to-end regression verification, production deployment (Atlas M0 + Render + Vercel), live multi-tab QA, and portfolio `README.md` polish.

---

### Sprint 1 — Monday, December 7, 2026 (3 Hours): Foundation, MongoDB Connection, Seed & Full Auth Slice
- **Daily Goal:** Stand up the clean TypeScript `client/` + `server/` repo, connect MongoDB, seed demo users + default rooms idempotently, and deliver a complete end-to-end Registration, Login, Demo Login, and `sessionStorage` session-hydration flow.
- **Hour-by-Hour Breakdown:**
  - **Hour 1 (Server Skeleton & DB):** Initialize root `package.json`, `server/` (TS + `tsx` + Express + Mongoose + Zod + `helmet` + `cors` + `bcryptjs` + `jsonwebtoken`), `env.ts`, `db.ts`, `User` / `Room` / `Message` Mongoose models with all exact indexes, `GET /api/health`, and `seedService.ts` (idempotent seed for demo accounts `Alex` & `Maya` + `#general` (`sortOrder: 1`), `#random` (`sortOrder: 2`), `#engineering` (`sortOrder: 3`) + 1 starter message per default room).
  - **Hour 2 (Auth API):** Build `authService.ts`, `auth.ts` middleware, `validate.ts`, `errorHandler.ts`, `authController.ts`, and `authRoutes.ts` (`register`, `login`, `demo`, `me`). Verify all endpoints via curl/PowerShell `Invoke-RestMethod`.
  - **Hour 3 (Client Auth UI & Tab Isolation):** Initialize `client/` (Vite + React + TS + Tailwind CSS + Zustand + `lucide-react` + `react-router-dom`), dark-mode theme tokens in `index.css`, `lib/api.ts`, `useAuthStore.ts` (`sessionStorage`), `LoginPage.tsx` (with 1-click Demo Alex / Maya buttons), `RegisterPage.tsx`, and protected placeholder `ChatPage.tsx` showing logged-in username + Logout.
- **Exact Files / Modules to Build:**
  - Root: `package.json`, `.gitignore`
  - Server: `server/src/config/{env,db}.ts`, `server/src/models/{User,Room,Message}.ts`, `server/src/types/{contracts,express.d}.ts`, `server/src/middleware/{auth,validate,errorHandler}.ts`, `server/src/services/{authService,seedService}.ts`, `server/src/controllers/{healthController,authController}.ts`, `server/src/routes/{index,authRoutes}.ts`, `server/src/app.ts`, `server/src/server.ts`, `server/.env.example`
  - Client: `client/src/index.css`, `client/src/types/contracts.ts`, `client/src/lib/api.ts`, `client/src/stores/useAuthStore.ts`, `client/src/pages/{LoginPage,RegisterPage,ChatPage}.tsx`, `client/src/App.tsx`, `client/.env.example`
- **Definition of Done Checklist:**
  - [ ] `npm run dev` from root starts both Express (`:5000`) and Vite (`:5173`) with zero TS errors.
  - [ ] `GET /api/health` returns `{ status: "ok", db: "connected" }`.
  - [ ] Startup seed runs idempotently (restarting server twice creates zero duplicate users/rooms/messages).
  - [ ] Registering a new user hashes password (verified in DB: `passwordHash` starts with `$2a$12$` or `$2b$12$`) and logs in cleanly.
  - [ ] Opening Tab 1 → Demo Alex and Tab 2 → Demo Maya preserves independent sessions on reload via `sessionStorage`.
- **Verification Steps:**
  - Run `npm --prefix server run typecheck` and `npm --prefix client run typecheck`.
  - Register a user, refresh the page (stays logged in via `/api/auth/me`), click Logout (redirects to `/login`, token cleared).
  - Open two normal browser tabs: sign in as Alex in Tab 1, Maya in Tab 2; refresh both and confirm each keeps its own identity.
- **AI Coding Agent Guardrails:**
  - *DO NOT* install Socket.io handlers or build the chat message UI yet—keep `ChatPage.tsx` a clean authenticated placeholder.
  - *DO NOT* use `localStorage` for JWTs; enforce `sessionStorage` key `pulsechat_token`.
  - *DO NOT* add OAuth, email verification, or refresh tokens.
  - *DO NOT* put Mongoose queries directly inside controllers.

---

### Sprint 2 — Tuesday, December 8, 2026 (3 Hours): Rooms REST API, Dark-Mode App Shell & Room Navigation
- **Daily Goal:** Build the Rooms REST API and the full dark-mode two-pane desktop UI shell (sidebar, seeded room list, Create Room modal, chat header, empty/loading states) so users can browse, create, and switch between rooms cleanly.
- **Hour-by-Hour Breakdown:**
  - **Hour 1 (Rooms Backend):** Implement `roomService.ts` (sorted listing, slug generation, duplicate slug `409` handling, room lookup), `roomController.ts`, and `roomRoutes.ts` (`GET /api/rooms`, `POST /api/rooms`). Wire `GET /api/rooms/:roomId/messages` baseline initial load (`limit=30`) in `messageService.ts` + `messageController.ts`.
  - **Hour 2 (Chat Shell & Sidebar):** Implement `useChatStore.ts` (rooms, `activeRoomId`, initial message fetch with `AbortController` + `roomSwitchSeq`), `Sidebar.tsx`, `RoomItem.tsx`, `ChatHeader.tsx`, and `CreateRoomModal.tsx` (accessible modal with slug preview & validation error display).
  - **Hour 3 (Message List Read-Only & States):** Implement read-only `MessageList.tsx` and `MessageBubble.tsx` (rendering seeded starter messages with proper grouping, dark-mode contrast tokens, timestamps, empty-room state, and loading skeletons) plus `ChatPage.tsx` full two-pane integration.
- **Exact Files / Modules to Build:**
  - Server: `server/src/services/{roomService,messageService}.ts`, `server/src/controllers/{roomController,messageController}.ts`, `server/src/routes/roomRoutes.ts`, update `server/src/routes/index.ts`
  - Client: `client/src/stores/useChatStore.ts`, `client/src/lib/formatters.ts`, `client/src/components/layout/Sidebar.tsx`, `client/src/components/rooms/{RoomItem,CreateRoomModal}.tsx`, `client/src/components/chat/{ChatHeader,MessageList,MessageBubble}.tsx`, update `client/src/pages/ChatPage.tsx`
- **Definition of Done Checklist:**
  - [ ] Logging in automatically loads `#general`, `#random`, `#engineering` and selects `#general` showing its seeded starter message.
  - [ ] Creating a room (e.g., `"Design Critique"`) generates `#design-critique`, persists in MongoDB, and switches active view to the new room showing the empty-room state.
  - [ ] Duplicate room name/slug returns inline `409` error inside modal without crashing.
  - [ ] Switching between rooms displays correct history with zero layout overflow on desktop (`1280×800`).
- **Verification Steps:**
  - Create a new room, refresh page, confirm room persists in sidebar.
  - Attempt creating the same room name again and verify inline validation message appears.
  - Inspect computed colors in DevTools to verify dark-mode tokens (`#0B0F17`, `#111827`, `#1A2234`, `#F8FAFC`).
- **AI Coding Agent Guardrails:**
  - *DO NOT* wire Socket.io yet—keep Sprint 2 100% REST-driven so the room & UI foundation is cleanly verified in isolation.
  - *DO NOT* modify Sprint 1 auth files except importing `UserDTO` / `useAuthStore`.
  - *DO NOT* install any external UI component library (MUI, Chakra, AntD, shadcn boilerplate)—use pure Tailwind CSS + `lucide-react`.

---

### Sprint 3 — Wednesday, December 9, 2026 (3 Hours): Socket.io Auth, Real-Time Messaging & Idempotent Delivery States
- **Daily Goal:** Stand up authenticated Socket.io transport, single-room join/leave enforcement, live `room:created` broadcast, and real-time `message:send` with MongoDB persistence, `E11000` `(roomId, clientMessageId)` deduplication, and optimistic `sending → sent → failed (Retry)` UI.
- **Hour-by-Hour Breakdown:**
  - **Hour 1 (Socket Server Core):** Implement `sockets/socketAuth.ts` (JWT handshake + user lookup), `sockets/index.ts` (CORS, `maxHttpBufferSize: 16kb`, factory returning `io`), attach `io` to Express/HTTP server in `server.ts`, emit `room:created` from `roomController` on `POST /api/rooms`.
  - **Hour 2 (Room Join/Leave & Idempotent Send Handler):** Implement `handlers.ts` for `room:join` (atomic leave-old + join-new), `room:leave`, and `message:send` (Zod validation + `messageService.createMessage` with `E11000` duplicate-key catch returning canonical message without re-broadcasting + `Room.lastMessageAt` update + `io.to(roomId).emit('message:new')` + `ack`).
  - **Hour 3 (Client Socket Service & Composer):** Implement `useSocketStore.ts`, `lib/socketService.ts` (including automatic `room:join` on **every** `connect` event for `activeRoomId`—handling both initial boot timing races and server-restart reconnects cleanly), `MessageComposer.tsx` (Enter to send, Shift+Enter newline, char counter), and wire optimistic `sendMessage` (with offline short-circuit to `failed`), canonical `(createdAt, id)` `reconcileAck`/`receiveMessage`, `retryMessage`, and `dismissFailedMessage` in `useChatStore.ts`.
- **Exact Files / Modules to Build:**
  - Server: `server/src/sockets/{index,socketAuth,handlers}.ts`, update `server/src/services/messageService.ts`, `server/src/controllers/roomController.ts`, `server/src/server.ts`
  - Client: `client/src/stores/useSocketStore.ts`, `client/src/lib/socketService.ts`, `client/src/components/chat/MessageComposer.tsx`, update `client/src/stores/useChatStore.ts`, `client/src/components/chat/MessageBubble.tsx`, `client/src/pages/ChatPage.tsx`
- **Definition of Done Checklist:**
  - [ ] Unauthenticated socket connection (no token or invalid JWT) is rejected at handshake (`AUTH_REQUIRED` / `AUTH_INVALID`).
  - [ ] Alex (Tab 1) and Maya (Tab 2) both in `#general` exchange messages instantaneously (<150ms local), persisted across page refresh.
  - [ ] Alex in `#general` and Maya in `#random` do **not** receive each other's messages (strict room isolation).
  - [ ] Creating a room in Tab 1 immediately adds it to Tab 2's sidebar via `room:created`.
  - [ ] Temporarily stopping the server causes a sent message to flip to `failed` with working `Retry` (reusing same `clientMessageId`, zero DB duplicates when server restarts).
- **Verification Steps:**
  - Open Tab 1 (Alex) & Tab 2 (Maya) side-by-side: send 5 messages back and forth in `#general`, verify `sending -> sent` check icon, refresh both tabs and confirm exact order & count.
  - Switch Tab 2 to `#random`, send from Tab 1 in `#general`, verify Tab 2 sees nothing in `#random`.
  - Stop backend, send message in Tab 1 (confirm `failed` + Retry button appears), restart backend, wait for reconnect, click Retry, verify message delivers once and appears once in MongoDB.
- **AI Coding Agent Guardrails:**
  - *DO NOT* add typing indicators or presence rosters in Sprint 3—keep `handlers.ts` laser-focused on socket auth, room membership, and idempotent messaging.
  - *DO NOT* store `socket` instance inside React component state or Context; keep it strictly in `lib/socketService.ts` interacting with Zustand via `getState()`.
  - *DO NOT* generate a new `clientMessageId` on retry—always reuse the failed message's `clientMessageId`.

---

### Sprint 4 — Thursday, December 10, 2026 (3 Hours): Cursor Pagination, Scroll Preservation & Multi-Tab Room Presence
- **Daily Goal:** Upgrade message history to full composite-cursor pagination (`beforeCursor` + `afterCursor` endpoints) with jump-free upward scrolling, and add multi-tab-deduplicated room presence rosters + live sidebar online counts.
- **Hour-by-Hour Breakdown:**
  - **Hour 1 (Cursor Pagination Backend & Client):** Finalize `beforeCursor` and `afterCursor` composite `${createdAt}|${_id}` logic in `messageService.ts` using the `{ roomId: 1, createdAt: -1, _id: -1 }` index. Wire `loadOlderMessages` in `useChatStore.ts` and scroll-position preservation (`prevScrollHeight` restore in `useLayoutEffect`) + smart auto-scroll (`<= 120px` from bottom) + `"New messages ↓"` floating pill in `MessageList.tsx`.
  - **Hour 2 (Multi-Tab Presence Store on Server):** Implement `sockets/presenceStore.ts` (`Map<roomId, Map<userId, { user, sockets: Set<string> }>>`). Integrate into `room:join`, `room:leave`, `disconnect`, and `GET /api/rooms` (`onlineCount`). Broadcast `presence:room_users` to affected rooms and `room:presence_count` globally.
  - **Hour 3 (Presence UI):** Build `PresencePopover.tsx`, integrate live `"● N online"` pill into `ChatHeader.tsx`, and wire live `onlineCountByRoom` badges in `Sidebar.tsx` / `RoomItem.tsx`.
- **Exact Files / Modules to Build:**
  - Server: `server/src/sockets/presenceStore.ts`, update `server/src/services/{messageService,roomService}.ts`, `server/src/controllers/messageController.ts`, `server/src/sockets/handlers.ts`
  - Client: `client/src/components/chat/PresencePopover.tsx`, update `client/src/stores/useChatStore.ts`, `client/src/lib/socketService.ts`, `client/src/components/chat/{MessageList,ChatHeader}.tsx`, `client/src/components/rooms/RoomItem.tsx`
- **Definition of Done Checklist:**
  - [ ] Room with >35 messages loads latest 30 first, then clicking `"Load older messages"` (or scrolling to top) prepends older batch seamlessly without scroll-jump or duplicates.
  - [ ] Receiving a new live message while scrolled up does NOT yank the user to the bottom; instead displays `"New messages ↓"`.
  - [ ] Opening 2 tabs signed in as Alex in `#general` shows online count `1` (deduplicated); closing 1 tab keeps count `1`; closing the 2nd tab drops count to `0`.
  - [ ] Sidebar shows live online counts for rooms other than the active room.
- **Verification Steps:**
  - Send 35 quick messages (or seed 35 via temporary local script, then verify pagination upward across 2 pages while Tab 2 sends a live message—confirm zero skipped or duplicated items).
  - Test multi-tab presence: Tab 1 (Alex) + Tab 2 (Alex) + Tab 3 (Maya) in `#general` → count shows `2` (`Alex`, `Maya`); close Tab 1 → still `2`; switch Tab 3 to `#random` → `#general` shows `1`, `#random` shows `1` live in sidebar.
- **AI Coding Agent Guardrails:**
  - *DO NOT* use MongoDB `.skip()` for pagination—use strict composite cursor range queries.
  - *DO NOT* add typing indicators yet (reserved for Sprint 5).
  - *DO NOT* re-fetch `GET /api/rooms` on every presence event—update `onlineCountByRoom` directly from `room:presence_count`.

---

### Sprint 5 — Friday, December 11, 2026 (3 Hours): Typing Indicators, Reconnect Backfill & Race-Condition Hardening
- **Daily Goal:** Deliver bulletproof per-room typing indicators (throttle, idle debounce, server 4s TTL, disconnect cleanup), full reconnect + missed-message sync (`afterCursor`), and verified room-switch race protection.
- **Hour-by-Hour Breakdown:**
  - **Hour 1 (Authoritative Typing Engine):** Implement `sockets/typingStore.ts` (`Map<roomId, Map<userId, { username, timer }>>` with 4000ms auto-expiry TTL and `clearUserFromRoom` / `clearAll`). Wire `typing:start`, `typing:stop`, auto-clear on `message:send`, `room:leave`, `room:join` (previous room), and `disconnect` (when last socket leaves room). Return initial `typingUsers` in `room:join` ack.
  - **Hour 2 (Client Typing UI & Isolated Subscription):** Build `TypingIndicator.tsx` (subscribing *only* to `typingByRoom[activeRoomId]`, filtering self, formatting 1 / 2 / 3+ users inside fixed `24px` container) and wire client-side 1500ms throttle + 2000ms idle debounce + send/clear/blur/switch stop triggers in `MessageComposer.tsx` and `useChatStore.ts`.
  - **Hour 3 (Reconnect Sync, Connection Banner & Race Hardening):** Build `ConnectionBanner.tsx` (Disconnected / Reconnecting / Back online flash / Cold-start >3s notice). Extend `socketService.ts`'s `connect` handler (which already re-joins `activeRoomId` from Sprint 3) so reconnects (`hasConnectedOnce === true`) also refresh `GET /api/rooms` and trigger `syncMissedMessages` (`afterCursor`, with >100 reset preserving local `failed`/`sending` bubbles), and halt reconnect + logout cleanly on `AUTH_EXPIRED`. Wire the same `syncMissedMessages` path into `switchRoom` re-entry and add `room:join` ack failure recovery (`RATE_LIMITED` single 1s retry, `NOT_FOUND` fallback). Audit `switchRoom` `AbortController` + `roomSwitchSeq` under rapid clicking.
- **Exact Files / Modules to Build:**
  - Server: `server/src/sockets/typingStore.ts`, update `server/src/sockets/handlers.ts`, `server/src/server.ts` (call `typingStore.clearAll()` on graceful shutdown)
  - Client: `client/src/components/chat/TypingIndicator.tsx`, `client/src/components/layout/ConnectionBanner.tsx`, update `client/src/components/chat/MessageComposer.tsx`, `client/src/lib/{socketService,formatters}.ts`, `client/src/stores/useChatStore.ts`, `client/src/pages/ChatPage.tsx`
- **Definition of Done Checklist:**
  - [ ] Typing in Tab 1 shows `"Alex is typing..."` in Tab 2 within 200ms, never shows in Tab 1 (self-filtered), and never leaks into other rooms.
  - [ ] Pausing typing clears indicator after ~2s; sending clears it immediately; force-closing Tab 1 clears it immediately on disconnect (and within 4s max even if TCP hangs).
  - [ ] Taking Tab 2 offline (DevTools Network → Offline), sending 3 messages in Tab 1, and restoring Tab 2 Online automatically reconnects, shows `"Back online"`, and backfills all 3 missed messages in exact order with zero duplicates.
  - [ ] Rapidly clicking `#general → #random → #engineering → #general` 10 times in 2 seconds leaves the final room's messages, roster, and typing bar 100% accurate.
- **Verification Steps:**
  - Run the typing test matrix: (a) 2s idle stop, (b) submit stop, (c) room-switch stop, (d) kill tab abruptly, (e) 3 users typing simultaneously (`"Alex, Maya, and 1 other are typing..."` or `"2 others"`).
  - Run DevTools Offline/Online backfill test and inspect React DevTools Profiler to confirm `MessageList` does NOT re-render when `TypingIndicator` toggles.
- **AI Coding Agent Guardrails:**
  - *DO NOT* emit incremental `user_started_typing` / `user_stopped_typing` deltas to clients—always broadcast the authoritative `typingUsers[]` array from `typingStore`.
  - *DO NOT* let `TypingIndicator` state live in `ChatPage` component state (causes whole chat pane to re-render on every keystroke).
  - *DO NOT* auto-retry socket reconnect forever when server returns `AUTH_EXPIRED` or `AUTH_INVALID`.

---

### Sprint 6 — Saturday, December 12, 2026 (3 Hours): Security Hardening, Rate Limiting, Mobile Drawer & Accessibility Polish
- **Daily Goal:** Lock down all security & abuse guardrails (REST + Socket rate limiting, XSS/sanitization verification, strict CORS & Helmet headers) and complete mobile responsiveness (`<768px` drawer) and WCAG AA accessibility polish.
- **Hour-by-Hour Breakdown:**
  - **Hour 1 (Security & Rate-Limit Hardening):** Implement `middleware/rateLimiter.ts` (Auth, Demo, Room Creation, Global API profiles + `trust proxy`), `sockets/socketRateLimiter.ts` (per-user sliding-window limiters: `5/5s` messages, `2/1s` typing, `20/10s` joins + periodic cleanup sweep with `stopCleanup()`), content control-char sanitizer helper shared by `roomService` & `messageService`, Helmet CSP check, and strict `CLIENT_ORIGIN` allowlist validation in `env.ts`.
  - **Hour 2 (Mobile Drawer & Responsive Polish):** Implement `MobileDrawer.tsx` (accessible slide-over `<768px`, `44×44px` hamburger button in `ChatHeader`, backdrop dismiss, `Escape` key close, auto-close on room select), verify `100dvh` mobile keyboard behavior, bubble widths, and presence popover fit on `375×812` viewport.
  - **Hour 3 (Accessibility, Error Polish & Audit):** Add keyboard focus management & `aria-modal` to `CreateRoomModal` and `MobileDrawer`, `role="log" aria-live="polite"` to `MessageList`, `aria-live="polite"` to `TypingIndicator`, focus-visible outlines across every button/input, clean 401 expiry flow, and cold-start >3s banner polish.
- **Exact Files / Modules to Build:**
  - Server: `server/src/middleware/rateLimiter.ts`, `server/src/sockets/socketRateLimiter.ts`, update `server/src/config/env.ts`, `server/src/app.ts`, `server/src/routes/{authRoutes,roomRoutes}.ts`, `server/src/sockets/handlers.ts`, `server/src/services/{messageService,roomService}.ts`
  - Client: `client/src/components/layout/MobileDrawer.tsx`, update `client/src/components/chat/{ChatHeader,MessageList,MessageComposer,PresencePopover}.tsx`, `client/src/components/rooms/CreateRoomModal.tsx`, `client/src/pages/ChatPage.tsx`
- **Definition of Done Checklist:**
  - [ ] Sending `<img src=x onerror=alert(1)>` renders strictly as literal escaped text with zero script execution.
  - [ ] Bursting 7 messages in 2 seconds succeeds for first 5 and returns clean `RATE_LIMITED` feedback on 6th & 7th without crashing UI.
  - [ ] Mobile viewport (`375×812`) has zero horizontal scroll overflow, smooth slide-over room drawer, and usable composer + presence popover.
  - [ ] Full keyboard-only walkthrough (Tab/Enter/Escape) works cleanly across Login, Create Room, Switch Room, Send Message, and Open/Close Presence Popover.
  - [ ] Zero console errors, zero React key/hydration warnings, zero TypeScript errors across client & server.
- **Verification Steps:**
  - Paste XSS payloads (`<script>alert(1)</script>`, `<img src=x onerror=alert(1)>`, `javascript:alert(1)`) into room name, room description, and chat message—confirm plain-text rendering everywhere.
  - Test `375×812` (iPhone SE/13) and `1440×900` viewports in Chrome DevTools responsive mode.
  - Run Lighthouse Accessibility check locally (`>= 90` score).
- **AI Coding Agent Guardrails:**
  - *DO NOT* add P1 features yet—finish Sprint 6 hardening and Sprint 7 testing/deployment first.
  - *DO NOT* use wildcard `*` in CORS config or weaken Helmet headers to silence errors—fix origin config properly.
  - *DO NOT* HTML-escape message content before saving to MongoDB (strip control chars only; rely on React text-node escaping).

---

### Sprint 7 — Sunday, December 13, 2026 (3 Hours): End-to-End Regression Audit, Production Deployment & Final Live QA
- **Daily Goal:** Verify 100% pass across all automated server/client test suites accumulated in Sprints 1–6 (plus any cross-sprint gap coverage), deploy production infrastructure (MongoDB Atlas M0 + Render + Vercel), execute the full live multi-tab pre-launch QA checklist, and finalize portfolio documentation.
- **Hour-by-Hour Breakdown:**
  - **Hour 1 (Full Regression & Build Verification):** Run complete `server/` + `client/` builds, typechecks, and Vitest suites (`mongodb-memory-server`), verify zero open handles and zero Atlas dependency, add any missing edge-case coverage, and add `client/vercel.json`.
  - **Hour 2 (Production Deployment):** Provision MongoDB Atlas M0 cluster + least-privilege DB user, deploy `server/` to Render Web Service (verify `/api/health` and auto-seed), deploy `client/` to Vercel with `vercel.json` SPA rewrite and prod env vars, update Render `CLIENT_ORIGIN` to exact Vercel URL.
  - **Hour 3 (Live Multi-Tab Pre-Launch QA & Portfolio Polish):** Run the full Section 7.4 QA Checklist against the **live Vercel + Render + Atlas production URL** (multi-tab Demo Alex + Maya, room isolation, typing accuracy, offline reconnect sync, mobile viewport, clean console). Write crisp portfolio `README.md` with architecture diagram, live link, demo instructions, and local run steps. *(Only if ≥30 min remain with 100% green QA: optionally pick ONE P1 stretch item, e.g., sidebar unread badges.)*
- **Exact Files / Modules to Build:**
  - Server Tests: `server/vitest.config.ts`, `server/tests/{setup,auth,rooms,realtime}.test.ts`
  - Client Tests & Deploy: `client/vercel.json`, `client/src/stores/useChatStore.test.ts`, `client/src/lib/formatters.test.ts`
  - Docs: `README.md`
- **Definition of Done Checklist:**
  - [ ] `npm --prefix server test` passes 100% using `mongodb-memory-server` (zero dependency on Atlas or local mongod).
  - [ ] `npm --prefix client test` and `npm --prefix client run build` and `npm --prefix server run build` all pass with exit code `0`.
  - [ ] Live production URL on Vercel connects cleanly to Render WebSocket (`wss://`) and persists messages in MongoDB Atlas M0.
  - [ ] Every single checkbox in Section 7.4 Pre-Launch QA Checklist passes on the live production URL with zero console errors.
- **Verification Steps:**
  - Run full CI verification locally: `npm --prefix server run build && npm --prefix server test && npm --prefix client run build && npm --prefix client test`.
  - Open production URL in two normal tabs → Demo Alex + Demo Maya → verify live messaging, typing, presence, room creation, reload persistence, and DevTools zero-error console.
- **AI Coding Agent Guardrails:**
  - *DO NOT* allow test scripts to connect to `MONGODB_URI` from `.env`—tests must fail fast if `NODE_ENV !== 'test'` or if a non-memory non-test DB name is supplied.
  - *DO NOT* leave open `setInterval` or `setTimeout` handles after tests finish (call `typingStore.clearAll()`, `socketRateLimiter.stopCleanup()`, `io.close()`, `mongoose.disconnect()`, and `mongoServer.stop()` in `afterAll`).
  - *DO NOT* start P1 stretch features until production deployment and the full QA checklist are 100% signed off.

---

## 7. Testing, Deployment, and Final Verification Checklist

### 7.1 Incremental TDD Testing Strategy (Vitest Across Sprints 1–6, Full Audit in Sprint 7)

#### Backend Integration Suite (`server/tests/`) — Vitest + Supertest + `socket.io-client` + `mongodb-memory-server`
- **Isolation Guarantee:** `tests/setup.ts` starts an ephemeral `MongoMemoryServer` (or uses `MONGODB_TEST_URI` ONLY if the database name ends with `_test` or `-test`; throws immediately otherwise). Never touches Atlas or dev databases.
- **High-Leverage Test Cases (8 Focused Suites):**
  1. **Auth Lifecycle (`auth.test.ts`):** Register → `201` + hashed password not leaked; duplicate email/username → `409`; login wrong password → `401`; `GET /api/auth/me` with valid vs missing/expired JWT; `POST /api/auth/demo` signs in `alex` and `maya`.
  2. **Rooms API (`rooms.test.ts`):** Seeded defaults present & ordered; create room → `201` with normalized slug; duplicate slug → `409`.
  3. **Socket Auth (`realtime.test.ts`):** Reject connection without token (`AUTH_REQUIRED`) and with tampered token (`AUTH_INVALID`); accept valid JWT.
  4. **Room Isolation (`realtime.test.ts`):** Socket A in `#general`, Socket B in `#random`; A sends message → B receives nothing; A receives canonical `message:new` + `ack`.
  5. **Idempotent Persistence (`realtime.test.ts`):** Emit `message:send` twice with identical `(roomId, clientMessageId)` → both acks return identical `message.id`, MongoDB count for that `clientMessageId` is strictly `1`, and room receives `message:new` only once.
  6. **Cursor Pagination & Backfill (`realtime.test.ts`):** Insert 35 messages; verify `?limit=30` returns newest 30 ascending + `hasMore: true` + `nextCursor === messages[0].cursor`; `?beforeCursor=...` returns remaining 5 without overlap + `hasMore: false` + `nextCursor: null`; `?afterCursor=...` returns only strictly newer messages with forward `nextCursor` (`null` when `hasMore: false`).
  7. **Multi-Tab Presence & Typing Cleanup (`realtime.test.ts`):** Connect 2 sockets for User A in `#general` → `count === 1`; disconnect 1 socket → still `1`; emit `typing:start` then disconnect last socket → room receives `typing:update` with `[]` and `presence:room_users` with `count === 0`.
  8. **Socket Rate Limit (`realtime.test.ts`):** Burst 6 `message:send` events within 1 second → first 5 return `ok: true`, 6th returns `{ ok: false, error: { code: 'RATE_LIMITED' } }`.

#### Frontend Targeted Unit Suite (`client/src/**/*.test.ts`) — Vitest
1. **`useChatStore.test.ts`:** Optimistic message reconciled by `ack`-first OR `message:new`-first never duplicates; late-retried `failed` bubble sorts into canonical `(createdAt, id)` order; `roomSwitchSeq` ignores out-of-order history responses; `afterCursor` merge deduplicates overlapping IDs and preserves unsent `failed` bubbles across >100-message resets.
2. **`formatters.test.ts`:** Typing banner text for 0, 1, 2, 3, and 5 typers (with self excluded).

### 7.2 Required Environment Variables

#### Server (`server/.env.example`)
| Variable | Local Example | Production (Render) | Required | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `NODE_ENV` | `development` | `production` | Yes | Controls logging, `trust proxy`, strict CORS guard |
| `PORT` | `5000` | *(injected by Render)* | Yes | HTTP + Socket.io port |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/pulsechat_dev` | `mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/pulsechat?retryWrites=true&w=majority` | Yes | MongoDB connection string |
| `JWT_SECRET` | `<32+ char random local secret>` | `<64-char CSPRNG secret>` | Yes | HS256 signing key (startup fails if `< 32` chars) |
| `JWT_EXPIRES_IN` | `24h` | `24h` | No (default `24h`) | Access token TTL |
| `CLIENT_ORIGIN` | `http://localhost:5173` | `https://<your-app>.vercel.app` | Yes | Comma-separated CORS allowlist (no `*` in prod) |
| `ENABLE_DEMO_LOGIN` | `true` | `true` | No (default `true`) | Enables `/api/auth/demo` for portfolio evaluators |

#### Client (`client/.env.example`)
| Variable | Local Example | Production (Vercel) | Required | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `VITE_API_URL` | `http://localhost:5000` | `https://<your-api>.onrender.com` | Yes | Base URL for REST requests |
| `VITE_SOCKET_URL` | `http://localhost:5000` | `https://<your-api>.onrender.com` | Yes | Socket.io server origin |
| `VITE_ENABLE_DEMO_LOGIN` | `true` | `true` | No (default `true`) | Shows Demo Alex / Maya buttons on Login page |

### 7.3 Practical Production Deployment Plan

1. **MongoDB Atlas (M0 Free Tier):**
   - Create an M0 cluster in the same geographic region as Render (e.g., `us-east-1` / Oregon) to minimize DB round-trip latency.
   - Create a dedicated DB user with **`readWrite`** role scoped strictly to the `pulsechat` database (never Atlas Admin).
   - Network Access: allow Render outbound egress (`0.0.0.0/0` is standard for Render free tier without static IPs; protected by strong random credentials + TLS).
   - Verify Mongoose indexes build automatically on initial boot (`seedService` runs idempotently once DB connects).

2. **Backend — Render Web Service (Free or Starter Tier):**
   - Connect GitHub repo, set **Root Directory:** `server`.
   - **Build Command:** `npm ci && npm run build` (`tsc` compiles `src/` → `dist/`).
   - **Start Command:** `npm start` (`node dist/server.js`).
   - **Health Check Path:** `/api/health`.
   - Set all Server env vars (temporarily placeholder `CLIENT_ORIGIN`, updated in Step 4).
   - **Single-Instance Note:** Render runs a single Node instance by default, which is exact for our in-memory `presenceStore` and `typingStore`. *(Post-MVP scaling beyond 1 instance requires `@socket.io/redis-adapter` + Redis presence hashes.)*
   - **Free-Tier Cold-Start Mitigation:** Free Render instances spin down after 15 min idle (~15–30s cold start). Client displays the friendly cold-start banner if initial request exceeds 3s and uses `reconnectionAttempts: Infinity` so WebSockets attach automatically once warm.

3. **Frontend — Vercel:**
   - Connect GitHub repo, set **Root Directory:** `client`, **Framework Preset:** `Vite`.
   - **Build Command:** `npm run build`, **Output Directory:** `dist`.
   - Include `client/vercel.json`:
     ```json
     {
       "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
     }
     ```
     (Ensures direct visits or refreshes on `/chat` or `/register` never return a 404.)
   - Set `VITE_API_URL`, `VITE_SOCKET_URL`, and `VITE_ENABLE_DEMO_LOGIN`.

4. **CORS Finalization:**
   - Copy the final Vercel production URL (e.g., `https://pulsechat.vercel.app`, **no trailing slash**) into Render's `CLIENT_ORIGIN` env var and trigger a quick redeploy.

### 7.4 Final Pre-Launch QA Checklist (Execute Against Live Production URL)

- [ ] **Multi-Tab Real-Time Sync (`sessionStorage`):** Open production URL in **two normal browser tabs** (no Incognito). Click **Sign in as Alex** in Tab 1 and **Sign in as Maya** in Tab 2. Confirm both stay logged into their distinct accounts across page refreshes and exchange messages in `#general` instantaneously (`sending` → `sent`).
- [ ] **Custom Registration & Auth Guards:** Register a fresh user in a third tab, verify invalid password shows `401` error, verify clearing `sessionStorage` redirects to `/login`, verify Logout disconnects socket immediately.
- [ ] **Room Creation & Isolation:** Create `#qa-test` in Tab 1 → confirm it appears live in Tab 2's sidebar. Keep Tab 1 in `#qa-test` and Tab 2 in `#general` → send messages in both → confirm zero cross-room leakage.
- [ ] **Typing Status Accuracy:** Type in Tab 1 → confirm `"Alex is typing..."` appears in Tab 2 only when both are in the same room. Verify indicator clears: (a) ~2s after stopping, (b) immediately upon sending, (c) immediately upon switching rooms, and (d) immediately (or ≤4s) when Tab 1 is closed abruptly.
- [ ] **Multi-Tab Presence Deduplication:** Sign in as Alex in two tabs inside `#general` → verify online count stays `1` (not `2`); close one tab → count remains `1`; close second tab → count drops to `0` and updates sidebar badge live.
- [ ] **Pagination & Scroll Anchor:** In a room with >30 messages, load older history → confirm older messages prepend with zero scroll jump and zero duplicates. While scrolled up, send a message from Tab 2 → confirm `"New messages ↓"` pill appears without forcing scroll down.
- [ ] **Reconnect & Missed-Message Sync:** Toggle Tab 2 offline in DevTools, send 3 messages from Tab 1, toggle Tab 2 back online → confirm `"Reconnecting..."` banner transitions to `"Back online"` and all 3 missed messages appear in exact chronological order with zero duplicates.
- [ ] **Rapid Room Switch Stability:** Rapidly click between `#general`, `#random`, `#engineering` 10 times → confirm final room displays only its own messages, online roster, and typing status.
- [ ] **Security & Rate Limits:** Submit `<img src=x onerror=alert(1)>` as a message → renders literally as plain text. Burst 7 rapid messages → 6th/7th surface clean rate-limit error with Retry option; DB shows zero duplicate `clientMessageId` rows.
- [ ] **Responsive Mobile & Accessibility:** Test `375×812` mobile viewport (drawer open/close, backdrop/Escape dismiss, no horizontal overflow) and keyboard-only flow (`Tab`, `Enter`, `Shift+Enter`, `Escape`).
- [ ] **Clean Console Output:** Confirm **0** JavaScript runtime errors, **0** unhandled Promise rejections, **0** CORS/WebSocket handshake errors, and **0** React warnings in Chrome DevTools across both tabs.
