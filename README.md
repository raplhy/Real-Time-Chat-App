# PulseChat — Real-Time MERN Chat App

A focused, production-minded real-time public-room chat application built on the **MERN stack** (`MongoDB`, `Express`, `React`, `Node.js`) with **Socket.io v4** and **TypeScript** end-to-end.

> **Current Project Status:** **Pre-Sprint 1 (Specification & Architecture Phase Complete — `0 / 15` implementation tasks completed).**  
> All eight architectural, product, design, API, governance, and tracking documents have been written and cross-audited. Implementation runs across 7 consecutive daily 3-hour TDD sprints from **Monday, December 7, 2026** through **Sunday, December 13, 2026** (`21 hours` total). Live deployment links below will be populated during **Sprint 7 (Task 15)**.

---

## Why PulseChat Exists

Most portfolio Socket.io chat apps stop at echo loops that break under real network conditions: messages vanish during Wi-Fi drops, typing indicators stick permanently when tabs close, retries duplicate rows in MongoDB, offset pagination skips items as live messages arrive, rapid room switches corrupt state, and `localStorage` tokens prevent testing two accounts side-by-side in normal tabs.

PulseChat narrows scope strictly to public topic rooms (`#general`, `#random`, `#engineering`, plus user-created public channels) and invests its 21-hour build budget in real-time reliability, clean Express/Socket layering, WCAG 2.1 AA dark-mode UI craft, and isolated incremental TDD.

---

## Live Demo & 60-Second Two-Tab Evaluation Guide

| Service | Status / URL |
| :--- | :--- |
| **Live Web App (Vercel SPA)** | *Pending Sprint 7 (Task 15) deployment* — `https://<your-app>.vercel.app` |
| **Backend API & WebSocket (Render)** | *Pending Sprint 7 (Task 15) deployment* — `https://<your-api>.onrender.com` (`GET /api/health`) |

### 60-Second Multi-Tab Demo (Once Deployed or Running Locally)
No Incognito window or throwaway signup is required because PulseChat stores its HS256 JWT strictly in tab-isolated **`sessionStorage['pulsechat_token']`** (never `localStorage`, never cookies):
1. Open the app in **two normal browser tabs** side-by-side.
2. In **Tab 1**, click **Sign in as Alex** (`POST /api/auth/demo`, gated by `ENABLE_DEMO_LOGIN`).
3. In **Tab 2**, click **Sign in as Maya**. Both tabs auto-join `#general` and remain signed into separate identities across page reloads.
4. Send messages, observe real-time delivery states (`sending -> sent`), watch room-scoped typing indicators and deduplicated presence rosters update live, create a new public channel to watch `room:created` update Tab 2 instantly, or toggle DevTools **Offline -> Online** to verify automatic `afterCursor` missed-message backfill.

---

## Core Engineering Highlights

- **3-Layer Idempotent Messaging (`E11000`):** Every send carries a client UUIDv4 `clientMessageId` backed by a MongoDB unique compound index `{ roomId: 1, clientMessageId: 1 }`. Duplicate retries catch `E11000`, return the canonical `MessageDTO` in `ack`, and skip re-broadcasting `message:new`.
- **Offline Short-Circuit & Late-Retry Reconciliation:** `MessageComposer` stays interactive while disconnected; offline submits short-circuit directly to `status: 'failed'` without calling `socket.emit` (avoiding hidden Socket.io `sendBuffer` surprise replays). Online sends enforce a `10_000ms` ack `TIMEOUT`, retries reuse the exact original `clientMessageId`, reconciled persisted items sort canonically by `(createdAt, id)`, and in-memory room buckets cap persisted history at `300` messages.
- **Composite-Cursor Pagination (Zero `.skip()`):** `GET /api/rooms/{roomId}/messages` scans `{ roomId: 1, createdAt: -1, _id: -1 }` using composite `${createdAt}|${id}` cursors (`limit` `1..100`, default `30`), tie-breaking identical-millisecond timestamps on `_id`. `MessageList` preserves scroll position in `useLayoutEffect` on upward `beforeCursor` paging and applies `120px` bottom-threshold smart auto-scroll with a floating `"New messages ↓"` pill.
- **Unified `afterCursor` Backfill:** Both Socket reconnect (`hasConnectedOnce === true`) and initialized room re-entry share `syncMissedMessages` (`?afterCursor=<newestCursor>&limit=100`), preserving local `failed`/`sending` bubbles if `>100` missed messages trigger a fresh `limit=30` reset.
- **Multi-Tab Deduplicated Room Presence:** `PresenceStore` tracks `Map<roomId, Map<userId, { user, sockets: Set<string> }>>` so opening two tabs as the same user counts as `1` online user, broadcasting `presence:room_users` per room and `room:presence_count` globally for live sidebar counts.
- **Authoritative `4000ms` Typing TTL & Instant Multi-Tab Cleanup:** Client throttles `typing:start` (`1500ms`) and debounces `typing:stop` (`2000ms` idle + immediate on send/clear/blur/switch). Server `TypingStore` enforces a `4000ms` TTL, broadcasts canonical `typingUsers[]` snapshots (never deltas), and tracks `socketId` so `clearSocket` clears typing immediately if a user closes their typing tab while another tab stays connected. `TypingIndicator` uses a granular Zustand selector so typing updates never re-render `MessageList`.
- **Room-Switch Race Protection & Pinned Defaults:** `useChatStore.switchRoom` pairs `AbortController` with a monotonic `roomSwitchSeq`; the server enforces one active room per socket (`socket.data.currentRoomId`); `socketService` auto-emits `room:join` on every `connect`; `room:join` ack failures recover cleanly (`RATE_LIMITED` -> single `1000ms` retry; `NOT_FOUND` -> fallback to `#general`). Default rooms stay pinned via `Room.sortOrder` (`1` `#general`, `2` `#random`, `3` `#engineering`, `100` user rooms).
- **WCAG 2.1 AA Crisp Minimalist Dark Mode:** Pure Tailwind CSS + `lucide-react` (zero UI kits), strictly locking `16` dark-mode hex tokens (`#0B0F17`, `#111827`, `#1A2234`, `#232E45`, `#263147`, `#F8FAFC`, `#94A3B8`, `#8B9BB4`, `#0D6B63`, `#0F766E`, `#CCFBF1`, `#FFFFFF`, `#2DD4BF`, `#22C55E`, `#F59E0B`, `#F87171`) and `8` WCAG-verified deterministic `avatarColor` swatches (`#0D9488`, `#2563EB`, `#0E7490`, `#7C3AED`, `#E11D48`, `#C2410C`, `#D97706`, `#047857`), responsive down to `375×812` with `44×44px` tap targets and `MobileDrawer`.
- **Defense-in-Depth Security & Rate Limiting:** `bcryptjs` cost `12`, HS256 `24h` JWTs, plain-text `sanitizeText` stripping ASCII control chars without HTML-entity-encoding into MongoDB (strictly banning `dangerouslySetInnerHTML`), `16kb` REST & Socket caps, Helmet CSP (`default-src 'none'`, `nosniff`), strict `CLIENT_ORIGIN` allowlist rejecting `*` in production, REST `express-rate-limit` (`15/15m` register/login, `30/15m` demo, `5/10m` create room, `120/1m` global), and sliding-window `SocketRateLimiter` (`5/5000ms` messages, `2/1000ms` typing, `20/10000ms` room joins).

---

## Architecture Overview & Frozen Tech Stack

```text
Multi-Tab Browser (sessionStorage['pulsechat_token'])
        |                                  |
        | Static SPA (HTTPS)               | HTTPS REST (Bearer) + WSS Socket.io (socket.auth)
        v                                  v
+--------------------+          +-------------------------------------------+
| Vercel CDN         |          | Render Single-Instance Node 20+ (server/) |
| client/ (React 18  |          | Express 4 + Socket.io 4 + Shared Services |
| Vite + Tailwind +  |          | In-Memory Presence / Typing / RateLimiter |
| Zustand + TS)      |          +---------------------+---------------------+
+--------------------+                                | Mongoose 8 (.lean() reads)
                                                      v
                                        +---------------------------+
                                        | MongoDB Atlas M0          |
                                        | users | rooms | messages  |
                                        +---------------------------+
```

| Layer | Frozen Stack | Boundary Notes |
| :--- | :--- | :--- |
| **Repo Layout** | Single Git repo with self-contained `client/` and `server/` TypeScript (`strict: true`) packages; root `package.json` runs `concurrently` only | **No npm workspaces** or cross-package bundler coupling; DTOs manually mirrored in `contracts.ts` |
| **Backend (`server/`)** | Node.js 20+, TypeScript 5+, Express 4, Socket.io 4, Mongoose 8, Zod, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`, `tsx` | Controllers handle HTTP only; shared services own business logic & Mongoose; `createApp` / `createSocketServer` decoupled from `listen()` |
| **Frontend (`client/`)** | React 18, Vite, TypeScript 5+, Tailwind CSS, Zustand, `socket.io-client`, `lucide-react`, `react-router-dom` | Singleton `socketService.ts` accesses Zustand via `.getState()`; zero UI kits (`MUI`, `Chakra`, `AntD`, `shadcn` banned) |
| **Testing** | Vitest, Supertest, `socket.io-client`, `mongodb-memory-server`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom` | Fail-first incremental TDD across Sprints 1–6; `assertSafeTestDbUri()` blocks any non-test/Atlas URI |

---

## Repository Layout & Documentation Index

```text
Real-Time-Chat-App/
├── AGENTS.md                         # Enforceable AI & engineering rulebook
├── LICENSE                           # MIT License (Copyright 2026 Raffa Hamizan)
├── README.md                         # This file
├── .gitignore                        # Stack-accurate ignore rules (keeps .env.example tracked)
├── package.json                      # [Sprint 1 / Task 1] Concurrent local dev runner
├── docs/
│   ├── PRD.md                        # Approved 7-section Product Requirements Document
│   ├── ARCHITECTURE.md               # Runtime topology, module boundaries & failure matrix
│   ├── DESIGN_SYSTEM.md              # 16 core tokens, 8 avatar swatches & 13 component specs
│   ├── api-specification.yaml        # OpenAPI 3.0.3 (8 REST routes + x-socketio-contract)
│   ├── PHASES.md                     # Live 7-sprint / 15-task & Review Focus tracker
│   ├── MEMORY.md                     # Decision register, handoff snapshot & known pitfalls
│   └── superpowers/plans/
│       └── 2026-12-05-real-time-chat-app.md  # Executable 15-task TDD implementation plan
├── server/                           # [Sprint 1+] Express 4 + Socket.io 4 + Mongoose 8 API
└── client/                           # [Sprint 1+] React 18 + Vite + Tailwind + Zustand SPA
```

| Document | Purpose |
| :--- | :--- |
| [docs/PRD.md](docs/PRD.md) | Locked product requirements, schemas, REST/Socket contracts, security guardrails & 7-day sprints |
| [docs/superpowers/plans/2026-12-05-real-time-chat-app.md](docs/superpowers/plans/2026-12-05-real-time-chat-app.md) | 15-task fail-first TDD plan with exact signatures, assertions & 5 Review Focus pins |
| [AGENTS.md](AGENTS.md) | Source-of-truth precedence, dependency freeze, 3-tier command policy & verification gates |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System topology, layering boundaries, end-to-end traces, failure matrix & post-MVP scaling |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | WCAG 2.1 AA dark tokens, 8 deterministic avatar swatches, layout blueprints & a11y specs |
| [docs/api-specification.yaml](docs/api-specification.yaml) | Strict OpenAPI 3.0.3 specification for all 8 REST routes + `x-socketio-contract` |
| [docs/PHASES.md](docs/PHASES.md) | Live sprint/task tracker (`0 / 15` completed), DoD gates & Review Focus verification table |
| [docs/MEMORY.md](docs/MEMORY.md) | Locked architectural decision register (`D-01`–`D-10`), session handoff & known pitfalls |

---

## Local Development Setup & Verification Commands

> **Note:** `package.json`, `server/`, and `client/` are scaffolded in **Sprint 1 (Tasks 1–3)**. Once Sprint 1 lands, run the exact setup and verification commands below (requires Node.js 20+ and a local MongoDB instance for `dev`; automated server tests use `mongodb-memory-server` with zero external DB dependency).

### 1. Environment Variables (Matches `docs/PRD.md` Section 7.2)

Copy `server/.env.example` -> `server/.env` and `client/.env.example` -> `client/.env` (never commit `.env` files):

#### Server (`server/.env.example`)
| Variable | Local Example | Production (Render) | Required | Purpose |
| :--- | :--- | :--- | :---: | :--- |
| `NODE_ENV` | `development` | `production` | Yes | Controls logging, `trust proxy`, strict CORS wildcard guard |
| `PORT` | `5000` | *(injected by Render)* | Yes | HTTP + Socket.io listening port |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/pulsechat_dev` | `mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/pulsechat?retryWrites=true&w=majority` | Yes | MongoDB connection string |
| `JWT_SECRET` | `<32+ char random local secret>` | `<64-char CSPRNG secret>` | Yes | HS256 signing key (startup fails if `< 32` chars) |
| `JWT_EXPIRES_IN` | `24h` | `24h` | No (`24h`) | Access token TTL |
| `CLIENT_ORIGIN` | `http://localhost:5173` | `https://<your-app>.vercel.app` | Yes | Comma-separated CORS allowlist (no `*` in production) |
| `ENABLE_DEMO_LOGIN` | `true` | `true` | No (`true`) | Enables `POST /api/auth/demo` for portfolio evaluators |

#### Client (`client/.env.example`)
| Variable | Local Example | Production (Vercel) | Required | Purpose |
| :--- | :--- | :--- | :---: | :--- |
| `VITE_API_URL` | `http://localhost:5000` | `https://<your-api>.onrender.com` | Yes | Base URL for HTTPS REST requests |
| `VITE_SOCKET_URL` | `http://localhost:5000` | `https://<your-api>.onrender.com` | Yes | Socket.io server origin |
| `VITE_ENABLE_DEMO_LOGIN` | `true` | `true` | No (`true`) | Shows Quick Demo Alex & Maya buttons on Login page |

### 2. Run & Verify Commands
```bash
# Concurrent local development (Express API on :5000, Vite React SPA on :5173)
npm run dev

# Server verification (isolated mongodb-memory-server; never touches Atlas/dev DB)
npm --prefix server run typecheck
npm --prefix server run build
npm --prefix server test

# Client verification (jsdom + Testing Library)
npm --prefix client run typecheck
npm --prefix client run build
npm --prefix client test
```

---

## Production Deployment Summary (Sprint 7 / Task 15)

1. **MongoDB Atlas M0:** Provision a free M0 cluster in a Render-adjacent region with a least-privilege `readWrite` user scoped strictly to the `pulsechat` database and TLS SRV connection string. Startup seeding (`seedService.ts`) runs idempotently on boot.
2. **Render Web Service (`server/`):** Set Root Directory `server`, Build Command `npm ci && npm run build`, Start Command `npm start`, Health Check Path `/api/health`. Runs as a single Node instance (matching process-local `PresenceStore`, `TypingStore`, and `SocketRateLimiter`), with `app.set('trust proxy', 1)` and a client-side `>3000ms` cold-start wake-up banner.
3. **Vercel SPA (`client/`):** Set Root Directory `client`, Vite preset (`npm run build`, output `dist`), and include `client/vercel.json` (`/(.*) -> /index.html`) so direct visits or reloads on `/chat` or `/register` never 404.
4. **CORS Finalization:** Update Render `CLIENT_ORIGIN` to the exact deployed Vercel origin (no trailing slash) and redeploy.

---

## Scope Boundaries

- **Locked P0 Out-of-Scope Exclusions:** Private/password/invite rooms, moderation roles (admin/kick/ban), 1:1 Direct Messages (DMs), file/image/audio/video uploads, link unfurling, emoji pickers, message reactions, threaded replies, `@mentions`, per-user read receipts, full-text message search, OAuth/email verification/password reset/refresh-token rotation, Redis Socket.io adapter / clustering (documented as post-MVP scaling path in `docs/ARCHITECTURE.md`), WebRTC voice/video, push notifications, PWA offline write queues, and external UI kits (`MUI`, `Chakra`, `AntD`, `shadcn`).
- **Deferred P1 Stretch Items** *(locked until all 15 tasks and the Sprint 7 11-item live QA checklist pass 100%)*: Per-room sidebar unread badges, Light Mode toggle, and edit/delete own message.

---

## License

Licensed under the **MIT License**. See [LICENSE](LICENSE) for full text (`Copyright (c) 2026 Raffa Hamizan`).
