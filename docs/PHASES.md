# PulseChat — Operational Phase & Task Tracker (`docs/PHASES.md`)

Living execution ledger tracking all **7 daily sprints** and **15 sequential TDD tasks** for **PulseChat**. Derived strictly from `docs/PRD.md`, `docs/superpowers/plans/2026-12-05-real-time-chat-app.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, and `docs/api-specification.yaml`.

---

## 1. Execution Overview and Current Pointer

- **Schedule:** 7 consecutive daily sprints — **Monday, December 7, 2026** through **Sunday, December 13, 2026**
- **Time Budget:** Strictly **3 hours/day × 7 days = 21 hours total** (solo AI-assisted workflow)
- **Task Count & Cadence:** **15 sequential fail-first Vitest TDD tasks** (`Task 1`–`Task 15`); every day closes as an independent, runnable vertical slice

### Current Status Dashboard
| Field | Current Value |
| :--- | :--- |
| **Last Updated** | `2026-12-10` |
| **Documentation Phase** | **Complete** (`6 / 6` locked source docs + `2 / 2` living trackers audited) |
| **Implementation Progress** | `10 / 15` tasks completed (`66.7%`) |
| **Active Sprint** | `Sprint 5` — Fri, Dec 11, 2026 *(Ready — Sprint 4 Complete)* |
| **Next Executable Task** | **`Task 11`** — Server `TypingStore` (`4000ms` TTL + per-socket `clearSocket` + `clearAll()`), `typing:start`/`typing:stop`/auto-clear, isolated `TypingIndicator` (`h-6`), `MessageComposer` `1500ms`/`2000ms` throttle/debounce, `formatTypingBanner` |
| **Execution Mode** | **Subagent-driven** |
| **Review Focus Pins Green** | `4 / 5` |

---

## 2. Seven-Sprint and Fifteen-Task Master Matrix

| Task | Sprint & Date | Deliverable Summary | Depends On | Owning Test Suites | Strict Sprint Fence (Do NOT Pull Forward) | Status | Commit | Typecheck | Vitest |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **Task 1** | **Sprint 1**<br>Mon Dec 7, 2026 | Root `package.json` (`concurrently`), `.gitignore`, `server/` config (`env.ts`, `db.ts`, `AppError.ts`, `contracts.ts`), `User`/`Room`/`Message` models + indexes, idempotent `seedDatabase()`, `GET /api/health`, `createApp()`, isolated Vitest + `mongodb-memory-server` harness (`setup.ts`) | None | `server/tests/seed-health.test.ts` | No auth/rooms routes, no Socket.io, no `client/` scaffold | `Done` | `4f447c5` | `Pass` | `Pass` |
| **Task 2** | **Sprint 1**<br>Mon Dec 7, 2026 | Backend Auth REST API (`POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/demo`, `GET /api/auth/me`), `authService`, `requireAuth`, `validate`, `errorHandler` | `Task 1` | `server/tests/auth.test.ts` | No rooms routes, no Socket.io, no OAuth/refresh tokens | `Done` | `97167f1` | `Pass` | `Pass` |
| **Task 3** | **Sprint 1**<br>Mon Dec 7, 2026 | `client/` Vite + React 18 + TS + Tailwind + Vitest scaffold, `index.css` 16-hex tokens, mirrored `contracts.ts`, `api.ts`, `useAuthStore` (`sessionStorage['pulsechat_token']`), `LoginPage` (Demo Alex/Maya), `RegisterPage`, auth placeholder `ChatPage` | `Task 2` | `client/src/stores/useAuthStore.test.ts` | Keep `ChatPage` placeholder; no rooms UI, no Socket.io, no `localStorage` | `Done` | `ab6ee94` | `Pass` | `Pass` |
| **Task 4** | **Sprint 2**<br>Tue Dec 8, 2026 | `lib/sanitize.ts` (`sanitizeText`), Rooms REST API (`GET /api/rooms` pinned `sortOrder`, `POST /api/rooms`), baseline `GET /api/rooms/:roomId/messages` (`limit=30`) | `Task 1`, `Task 2` | `server/tests/rooms.test.ts` | REST-only; no Socket.io, no `beforeCursor`/`afterCursor` yet | `Done` | `a02b9b7` | `Pass` | `Pass` |
| **Task 5** | **Sprint 2**<br>Tue Dec 8, 2026 | `formatters.ts`, `useChatStore` (`#general` auto-select, `AbortController` + `roomSwitchSeq`), `Sidebar`, `RoomItem`, `CreateRoomModal`, `ChatHeader`, read-only `MessageList` & `MessageBubble`, dark two-pane `ChatPage` | `Task 3`, `Task 4` | `client/src/stores/useChatStore.rooms.test.ts` | 100% REST-driven; no Socket.io, no `MessageComposer`, no UI kits | `Done` | `4938a31` | `Pass` | `Pass` |
| **Task 6** | **Sprint 3**<br>Wed Dec 9, 2026 | `createSocketServer`, `socketAuthMiddleware` (HS256 + `.lean()` DB lookup), single-room `room:join` / `room:leave`, `room:created` broadcast from `POST /api/rooms`, graceful `cleanup()` | `Task 2`, `Task 4` | `server/tests/socket-auth-rooms.test.ts` | No `message:send`, no presence, no typing yet | `Done` | `af6d3b2` | `Pass` | `Pass` |
| **Task 7** | **Sprint 3**<br>Wed Dec 9, 2026 | `messageService.createMessage` (`E11000` dedupe returning canonical `MessageDTO` + `isDuplicate`), `message:send` handler (`NOT_IN_ROOM`, `Room.lastMessageAt`, conditional `message:new`) | `Task 4`, `Task 6` | `server/tests/realtime-messaging.test.ts` | No presence, no typing, no sliding-window rate limiter yet | `Done` | `cab9193` | `Pass` | `Pass` |
| **Task 8** | **Sprint 3**<br>Wed Dec 9, 2026 | `useSocketStore`, singleton `socketService` (auto `room:join` on every `connect`, `10_000ms` ack `TIMEOUT`), `MessageComposer`, optimistic `sending`/`sent`/`failed`, offline short-circuit, canonical `(createdAt, id)` late-retry sort, `300`-msg cap | `Task 5`, `Task 7` | `client/src/stores/useChatStore.messaging.test.ts` | No socket in React state/Context; reuse `clientMessageId` on retry; no typing/presence | `Done` | `0894bd3` | `Pass` | `Pass` |
| **Task 9** | **Sprint 4**<br>Thu Dec 10, 2026 | `parseCompositeCursor`, full `beforeCursor`/`afterCursor` pagination & `nextCursor` rules, `loadOlderMessages`, `syncMissedMessages`, `MessageList` scroll-anchor preservation + `120px` smart auto-scroll + `"New messages ↓"` pill | `Task 7`, `Task 8` | `server/tests/pagination.test.ts`<br>`client/src/stores/useChatStore.sync.test.ts`<br>`client/src/components/chat/MessageList.test.tsx` | Never use MongoDB `.skip()`; no typing indicators yet | `Done` | `28b15f8` | `Pass` | `Pass` |
| **Task 10** | **Sprint 4**<br>Thu Dec 10, 2026 | `PresenceStore` multi-tab deduplication, `presence:room_users` + global `room:presence_count`, `GET /api/rooms` `onlineCount`, `PresencePopover`, `ChatHeader` online pill, `RoomItem` count badge | `Task 6`, `Task 8` | `server/tests/presence.test.ts`<br>`client/src/stores/useChatStore.presence.test.ts`<br>`client/src/components/chat/PresencePopover.test.tsx` | Never re-fetch `GET /api/rooms` on presence events; no typing indicators yet | `Done` | `b838355` | `Pass` | `Pass` |
| **Task 11** | **Sprint 5**<br>Fri Dec 11, 2026 | Server `TypingStore` (`4000ms` TTL + per-socket `clearSocket` + `clearAll()`), `typing:start`/`typing:stop`/auto-clear, isolated `TypingIndicator` (`h-6`), `MessageComposer` `1500ms`/`2000ms` throttle/debounce, `formatTypingBanner` | `Task 10` | `server/tests/typing.test.ts`<br>`client/src/lib/formatters.test.ts` | Canonical `typingUsers[]` snapshots only (no deltas); never lift typing state into `ChatPage` | `Pending` | `—` | `—` | `—` |
| **Task 12** | **Sprint 5**<br>Fri Dec 11, 2026 | `ConnectionBanner` (`>3000ms` cold start, reconnecting, `2000ms` `"Back online"` flash), reconnect `GET /api/rooms` + `syncMissedMessages`, `AUTH_EXPIRED`/`AUTH_INVALID` reconnect halt, unified `switchRoom` re-entry backfill, `room:join` ack recovery (`RATE_LIMITED` `1000ms` single retry, `NOT_FOUND` `#general` fallback) | `Task 9`, `Task 11` | `client/src/stores/useChatStore.reconnect.test.ts` | Never loop reconnect on `AUTH_EXPIRED`/`AUTH_INVALID`; preserve local `failed`/`sending` bubbles across `>100` reset | `Pending` | `—` | `—` | `—` |
| **Task 13** | **Sprint 6**<br>Sat Dec 12, 2026 | Express `rateLimiter.ts` (`15/15m`, `30/15m`, `5/10m`, `120/1m`, `trust proxy`), `SocketRateLimiter` sliding windows (`5/5000ms`, `2/1000ms`, `20/10000ms`, `stopCleanup()`), Helmet CSP (`default-src 'none'`, `nosniff`), strict prod `CLIENT_ORIGIN` wildcard check | `Task 6`, `Task 11` | `server/tests/security-ratelimit.test.ts` | No `*` CORS in prod; no HTML-entity encoding into MongoDB; no P1 stretch items | `Pending` | `—` | `—` | `—` |
| **Task 14** | **Sprint 6**<br>Sat Dec 12, 2026 | `MobileDrawer` (`<768px`, `w-[280px] max-w-[85vw]`, `role="dialog" aria-modal="true"`, Escape/backdrop dismiss, focus return), `CreateRoomModal` focus trap, `role="log" aria-live="polite"`, `44×44px` tap targets, `375×812` zero overflow, `focus-visible` `#2DD4BF` rings | `Task 5`, `Task 12` | `client/src/components/a11y.test.tsx` | Pure Tailwind + `lucide-react` only; no MUI/Chakra/AntD/shadcn; no P1 stretch items | `Pending` | `—` | `—` | `—` |
| **Task 15** | **Sprint 7**<br>Sun Dec 13, 2026 | `client/vercel.json`, full CI gate (`typecheck` + `build` + `test` on both packages), Atlas M0 + Render + Vercel deploy + Render `CLIENT_ORIGIN` finalization, live 11-item Section 7.4 QA Checklist, portfolio `README.md` | `Tasks 1–14` | All `server/` & `client/` Vitest suites + live QA | Zero Atlas test coupling; zero open handles; P1 locked until 100% live QA + user approval | `Pending` | `—` | `—` | `—` |

---

## 3. Sprint Definition of Done and Gate Ledger

> **Hard Sequential Gate:** **Sprint `N+1` MUST NOT start while any Sprint `N` task, typecheck, Vitest suite, or DoD item is red.**

### Sprint 1 — Mon, Dec 7, 2026 (`Tasks 1–3`)
- [x] `npm run dev` starts Express (`:5000`) and Vite (`:5173`) cleanly; `server` and `client` `typecheck` + Vitest pass (`seed-health`, `auth`, `useAuthStore`).
- [x] `GET /api/health` returns `200 { status: "ok", db: "connected", uptimeSec }`; `seedDatabase()` is idempotent across restarts.
- [x] Passwords hash with `bcryptjs` cost `12`; Tab 1 Demo Alex and Tab 2 Demo Maya stay isolated across reloads via `sessionStorage['pulsechat_token']`.

### Sprint 2 — Tue, Dec 8, 2026 (`Tasks 4–5`)
- [x] `server/tests/rooms.test.ts` and `client/src/stores/useChatStore.rooms.test.ts` pass; both `typecheck` gates green.
- [x] Login auto-selects `#general` (`sortOrder` pinned `#general`, `#random`, `#engineering`); creating a room persists, switches view, and handles duplicate slug `409` inline.
- [x] Dark-mode two-pane desktop shell (`1280×800`) displays locked hex tokens with zero horizontal overflow.

### Sprint 3 — Wed, Dec 9, 2026 (`Tasks 6–8`)
- [x] `socket-auth-rooms.test.ts`, `realtime-messaging.test.ts`, and `useChatStore.messaging.test.ts` pass; both `typecheck` gates green.
- [x] Unauthenticated/invalid/deleted-user sockets rejected at handshake; live messaging works within room and is strictly isolated across rooms.
- [x] `room:created` updates Tab 2 sidebar live; stopping backend transitions send to `failed`, and Retry after restart reuses `clientMessageId` with zero DB duplicates (`E11000`).

### Sprint 4 — Thu, Dec 10, 2026 (`Tasks 9–10`)
- [x] `pagination.test.ts`, `useChatStore.sync.test.ts`, and `presence.test.ts` pass; both `typecheck` gates green.
- [x] `beforeCursor` upward paging preserves scroll anchor with zero duplicates; live messages while scrolled up (`>120px`) show `"New messages ↓"`.
- [x] Multi-tab same-user presence deduplicates (`2` tabs = count `1`); sidebar `onlineCount` updates live via `room:presence_count`.

### Sprint 5 — Fri, Dec 11, 2026 (`Tasks 11–12`)
- [ ] `typing.test.ts`, `formatters.test.ts`, and `useChatStore.reconnect.test.ts` pass; both `typecheck` gates green.
- [ ] Typing self-filters, stays room-scoped, clears on `2000ms` idle / send / room switch / abrupt tab close (`4000ms` server TTL), and does not re-render `MessageList`.
- [ ] DevTools Offline/Online reconnects, flashes `"Back online"`, backfills missed messages via `afterCursor`; 10-click rapid room switch lands cleanly.

### Sprint 6 — Sat, Dec 12, 2026 (`Tasks 13–14`)
- [ ] `security-ratelimit.test.ts` and `a11y.test.tsx` pass; `client` build and both `typecheck` gates green.
- [ ] `<img src=x onerror=alert(1)>` renders as literal escaped text; 7-message burst rejects 6th & 7th with `RATE_LIMITED`.
- [ ] `375×812` mobile viewport has zero horizontal overflow, working `MobileDrawer`, `44×44px` touch targets, full keyboard walkthrough, and zero console/React warnings.

### Sprint 7 — Sun, Dec 13, 2026 (`Task 15`)
- [ ] **Local CI Gate:** `server` and `client` `typecheck`, `build`, and `test` all exit `0` with zero open handles and zero Atlas dependency.
- [ ] **Deployment Milestones:**
  - [ ] **MongoDB Atlas M0:** Cluster provisioned in Render-adjacent region, `readWrite` DB user scoped to `pulsechat`, TLS SRV URI verified.
  - [ ] **Render Web Service:** Root `server`, `npm ci && npm run build`, `npm start`, Health Check `/api/health` returning `200`, auto-seed verified.
  - [ ] **Vercel SPA:** Root `client`, Vite build (`dist`), `client/vercel.json` rewrite active, `VITE_API_URL`/`VITE_SOCKET_URL`/`VITE_ENABLE_DEMO_LOGIN` configured.
  - [ ] **CORS Finalization:** Render `CLIENT_ORIGIN` updated to exact Vercel production URL (no trailing slash) and redeployed.
- [ ] **Live Pre-Launch QA Checklist (11 Items on Live Production URL — PRD Section 7.4):**
  - [ ] 1. Multi-Tab Real-Time Sync (`sessionStorage`: Demo Alex Tab 1 + Demo Maya Tab 2, no Incognito)
  - [ ] 2. Custom Registration, Invalid Login `401`, Auth Guard Redirect & Logout Disconnect
  - [ ] 3. Room Creation (`room:created` Live Sidebar Update) & Strict Cross-Room Isolation
  - [ ] 4. Typing Status Accuracy (2s Idle, Submit, Room Switch, Abrupt Tab Close ≤4s)
  - [ ] 5. Multi-Tab Same-User Presence Deduplication (`2` Tabs = `1`, Close 1 = `1`, Close 2 = `0`)
  - [ ] 6. Upward `beforeCursor` Pagination Scroll-Anchor Preservation & `"New messages ↓"` Pill
  - [ ] 7. DevTools Offline/Online Reconnect Banner & `afterCursor` Missed-Message Backfill
  - [ ] 8. Rapid 10-Click Room Switch Stability
  - [ ] 9. XSS Plain-Text Rendering & 7-Message Burst Rate Limit + Zero Duplicate `clientMessageId` Rows
  - [ ] 10. `375×812` Mobile Drawer & Full Keyboard Accessibility Walkthrough (`Tab`/`Enter`/`Shift+Enter`/`Escape`)
  - [ ] 11. Clean Console Output (`0` runtime errors, `0` unhandled rejections, `0` CORS/WS errors, `0` React warnings)
- [ ] Portfolio `README.md` finalized and committed.

---

## 4. Review Focus Verification Tracker

| # | Mandatory Edge Case | Owning Tasks | Owning Test Files | Expected Behavior | Status |
| :-: | :--- | :--- | :--- | :--- | :---: |
| **1** | Control-character / whitespace-only payloads (`"\u0000\u0007  \n\t"`) | `Task 4`, `Task 7` | `server/tests/rooms.test.ts`<br>`server/tests/realtime-messaging.test.ts` | Rejected with `VALIDATION_ERROR` (`400` REST / Socket ack) after `sanitizeText` + trim; zero invisible records saved | `Verified` — REST half in `server/tests/rooms.test.ts` (Task 4) and Socket `message:send` half in `server/tests/realtime-messaging.test.ts` (Task 7) |
| **2** | Malformed composite cursors, dual `beforeCursor`+`afterCursor`, or invalid `ObjectId` params | `Task 4`, `Task 9` | `server/tests/rooms.test.ts`<br>`server/tests/pagination.test.ts` | Returns `400 VALIDATION_ERROR` cleanly; never throws `500 CastError` | `Verified` — `roomId` ObjectId half in `server/tests/rooms.test.ts` (Task 4) and malformed/dual composite cursors, 12-char non-hex IDs, and out-of-range limits in `server/tests/pagination.test.ts` (Task 9) |
| **3** | Valid, unexpired JWT belonging to a deleted user | `Task 2`, `Task 6` | `server/tests/auth.test.ts`<br>`server/tests/socket-auth-rooms.test.ts` | Rejected with `401 AUTH_INVALID` on `GET /api/auth/me` and `AUTH_INVALID` on Socket handshake | `Verified` — REST half in `server/tests/auth.test.ts` (Task 2) and Socket handshake half in `server/tests/socket-auth-rooms.test.ts` (Task 6) |
| **4** | Same-millisecond `createdAt` tie across a pagination boundary | `Task 9` | `server/tests/pagination.test.ts` | Composite `(createdAt, _id)` tie-break returns every message once with zero skips or duplicates across `beforeCursor` & `afterCursor` | `Verified` — 35-message identical-millisecond `(createdAt, _id)` boundary tie-break across `beforeCursor` & `afterCursor` in `server/tests/pagination.test.ts` (Task 9) |
| **5** | Multi-tab same-user typing tab close (Tab 1 types & closes while Tab 2 stays open) | `Task 11` | `server/tests/typing.test.ts` | `typingStore.clearSocket` clears typing immediately on Tab 1 disconnect while `presenceStore` keeps user online via Tab 2 | `Pending` |

---

## 5. Phase Update Protocol

Every main agent or subagent executing a task MUST follow this exact sequence:

1. **Pre-Flight Load:** Read `AGENTS.md`, `docs/PHASES.md`, `docs/MEMORY.md`, and the active task section in `docs/superpowers/plans/2026-12-05-real-time-chat-app.md`. Confirm the previous task is `Done` and all prior sprint gates are green.
2. **Claim Active Task:** Update the single target row in Section 2 to `In Progress` and update Section 1's Current Status Dashboard (`Active Sprint`, `Next Executable Task`). Never mark more than one task `In Progress` simultaneously.
3. **Execute Fail-First TDD:** Write failing tests first, observe failure output, implement minimal passing code inside the task's sprint fence, and verify green pass.
4. **Run Mandatory Fresh Verification Gates:** Execute and read fresh exit-`0` output for:
   - `npm --prefix server run typecheck` and `npm --prefix server test` (when `server/` changed)
   - `npm --prefix client run typecheck` and `npm --prefix client test` (when `client/` changed)
   Confirm zero open handles and zero Atlas URI access.
5. **Commit & Record Evidence:** Create the task-scoped Git commit, then immediately update `docs/PHASES.md`:
   - Set task row `Status = Done`, record short commit hash, set `Typecheck = Pass` and `Vitest = Pass`.
   - Increment `Implementation Progress`, advance `Next Executable Task` (and `Active Sprint` when a sprint's DoD checkboxes are all checked).
   - Mark any newly verified Review Focus rows `Verified` with test file evidence and check off satisfied Section 3 DoD items.
   - Mirror the completed entry into `docs/MEMORY.md` Section 4 (`Task Completion Log` & `Active Session Handoff`).
