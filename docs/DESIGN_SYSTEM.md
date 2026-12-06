# PulseChat — Design System & UI Pattern Specification

**Document Role:** Authoritative visual tokens, deterministic avatar palette, typography/spacing scale, responsive layout blueprints, component state matrices, real-time async feedback patterns, and accessibility standards for **PulseChat**.  
**Companion Sources:** `docs/PRD.md`, `docs/superpowers/plans/2026-12-05-real-time-chat-app.md`, `AGENTS.md`, and `docs/ARCHITECTURE.md`.  
**Implementation Stack:** Pure Tailwind CSS + CSS custom properties (`client/src/index.css`) + `lucide-react` icons (zero external UI component kits).

---

## 1. Visual Philosophy and Core Design Tokens

### 1.1 Aesthetic Direction: Crisp Minimalist Dark Mode (Default)
PulseChat uses a **high-contrast dark-slate studio aesthetic** anchored by a restrained teal accent echoing the MERN card identity. Every visual choice earns its space:
- **Structure encodes meaning:** 4-step dark-slate surface elevation (`#0B0F17` → `#111827` → `#1A2234` → `#232E45`) separated by crisp `1px` hairlines (`#263147`) replaces decorative drop-shadow soup, glassmorphism blur, and neon glow clutter.
- **Controlled richness without noise:** The core 16 dark-mode tokens remain locked and calm so conversation content stays effortless to scan, while deterministic 8-color user avatars, directional message bubbles, subtle semantic status washes (`12%` opacity overlays), and purposeful micro-motion give the workspace clarity and warmth.
- **Direct, honest interface copy:** Sentence case, active verbs (`Sign in`, `Create room`, `Retry`, `Load older messages`), zero marketing buzzwords, and actionable empty/error states.

### 1.2 Locked 16-Hex Core Palette (Mathematically Verified WCAG 2.1 AA ≥ 4.5:1)
All 16 hex values below are **strictly locked** across `docs/PRD.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, and `client/src/index.css`. Do not alter or substitute them.

| CSS Variable | Locked Hex | Tailwind Usage | Role | Verified WCAG 2.1 Contrast |
| :--- | :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#0B0F17` | `bg-[#0B0F17]` | Main chat viewport & full-screen app backdrop | Base canvas (`L0`) |
| `--bg-sidebar` | `#111827` | `bg-[#111827]` | Left sidebar, top header, bottom composer, auth cards | Persistent chrome (`L1`) |
| `--bg-surface` | `#1A2234` | `bg-[#1A2234]` | Incoming message bubbles, inputs, modals, popovers | Elevated surface (`L2`) |
| `--bg-hover` | `#232E45` | `bg-[#232E45]` | Sidebar item hover, secondary button hover, active press | Interactive hover (`L3`) |
| `--border-subtle` | `#263147` | `border-[#263147]` | `1px` structural hairlines across panes, inputs, cards | Structural divider |
| `--text-primary` | `#F8FAFC` | `text-[#F8FAFC]` | Primary copy, message text, room titles, headings | `18.33:1` canvas / `16.96:1` sidebar / `15.18:1` surface / `12.96:1` hover |
| `--text-secondary` | `#94A3B8` | `text-[#94A3B8]` | Descriptions, timestamps, labels, typing text | `7.48:1` canvas / `6.92:1` sidebar / `6.19:1` surface |
| `--text-muted` | `#8B9BB4` | `text-[#8B9BB4]` | Placeholders, helper hints, char counters | `6.29:1` sidebar / `5.63:1` surface |
| `--accent-bubble` | `#0D6B63` | `bg-[#0D6B63]` | Own message bubble fill & primary CTA fill | `#FFFFFF` on `#0D6B63` = `6.36:1` |
| `--accent-bubble-hover` | `#0F766E` | `hover:bg-[#0F766E]` | Primary CTA hover fill | `#FFFFFF` on `#0F766E` = `5.47:1` |
| `--accent-bubble-meta` | `#CCFBF1` | `text-[#CCFBF1]` | Timestamp & delivery check icon inside own bubble | `#CCFBF1` on `#0D6B63` = `5.65:1` |
| `--text-on-accent` | `#FFFFFF` | `text-[#FFFFFF]` | Primary CTA label & own message bubble body text | `6.36:1` on `#0D6B63` / `5.47:1` on `#0F766E` |
| `--accent-bright` | `#2DD4BF` | `text-[#2DD4BF]` / `outline-[#2DD4BF]` | Active `#` icon, `3px` active room bar, focus ring, brand mark, links | `10.30:1` canvas / `9.53:1` sidebar |
| `--status-online` | `#22C55E` | `text-[#22C55E]` / `bg-[#22C55E]` | Online dot indicator, `"Back online"` flash banner | `8.42:1` canvas / `7.79:1` sidebar / `7.07:1` on `12%` wash |
| `--status-warn` | `#F59E0B` | `text-[#F59E0B]` / `bg-[#F59E0B]` | Reconnecting & `> 3000ms` cold-start warning banner | `8.93:1` canvas / `8.26:1` sidebar / `7.50:1` on `12%` wash |
| `--status-error` | `#F87171` | `text-[#F87171]` / `border-[#F87171]` | Validation errors, failed message label, `> 2000` char counter | `6.93:1` canvas / `6.41:1` sidebar / `5.74:1` surface / `5.44:1` on `12%` wash |

### 1.3 Blueprint for `client/src/index.css`
```css
@tailwind base;
@tailwind components;
@tailwind utilities;

:root {
  --bg-canvas: #0B0F17;
  --bg-sidebar: #111827;
  --bg-surface: #1A2234;
  --bg-hover: #232E45;
  --border-subtle: #263147;

  --text-primary: #F8FAFC;
  --text-secondary: #94A3B8;
  --text-muted: #8B9BB4;
  --text-on-accent: #FFFFFF;

  --accent-bubble: #0D6B63;
  --accent-bubble-hover: #0F766E;
  --accent-bubble-meta: #CCFBF1;
  --accent-bright: #2DD4BF;

  --status-online: #22C55E;
  --status-warn: #F59E0B;
  --status-error: #F87171;
}

@layer base {
  html,
  body,
  #root {
    height: 100%;
    background-color: var(--bg-canvas);
    color: var(--text-primary);
    font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    color-scheme: dark;
    -webkit-font-smoothing: antialiased;
  }

  button:not(:disabled),
  a[href] {
    cursor: pointer;
  }

  button:disabled,
  input:disabled,
  textarea:disabled {
    cursor: not-allowed;
  }
}

/* Subtle 3-dot typing pulse */
@keyframes pulsechat-dot {
  0%, 80%, 100% { opacity: 0.3; transform: translateY(0); }
  40% { opacity: 1; transform: translateY(-2px); }
}

.typing-dot {
  animation: pulsechat-dot 1.2s infinite ease-in-out;
}
.typing-dot:nth-child(2) { animation-delay: 0.16s; }
.typing-dot:nth-child(3) { animation-delay: 0.32s; }

/* Mandatory reduced-motion override */
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

---

## 2. Controlled Color Variety and Deterministic Avatar Palette

### 2.1 The 8 Locked WCAG-Verified `avatarColor` Swatches
`server/src/models/User.ts` (`avatarColor` enum) and `server/src/services/authService.ts` MUST use these exact 8 hex swatches. Every swatch passes **both** WCAG 2.1 AA normal-text contrast (`>= 4.5:1`) for its paired initial color **and** WCAG 1.4.11 non-text graphical boundary contrast (`>= 3.0:1`) against both `#0B0F17` canvas and `#111827` sidebar. Only `#FFFFFF` and `#0B0F17` (already in the 16 locked core tokens) are used as initial foregrounds.

| Index | Swatch Name | Background Hex (`avatarColor`) | Foreground Initial Hex | Initial Text Contrast | Boundary vs. `#0B0F17` / `#111827` |
| :---: | :--- | :---: | :---: | :---: | :---: |
| `0` | **Teal** | `#0D9488` | `#0B0F17` | `5.12:1` (AA ✓) | `5.12:1` / `4.74:1` |
| `1` | **Cobalt** | `#2563EB` | `#FFFFFF` | `5.17:1` (AA ✓) | `3.71:1` / `3.43:1` |
| `2` | **Cyan** | `#0E7490` | `#FFFFFF` | `5.36:1` (AA ✓) | `3.58:1` / `3.31:1` |
| `3` | **Violet** | `#7C3AED` | `#FFFFFF` | `5.70:1` (AA ✓) | `3.37:1` / `3.11:1` |
| `4` | **Rose** | `#E11D48` | `#FFFFFF` | `4.70:1` (AA ✓) | `4.08:1` / `3.78:1` |
| `5` | **Rust** | `#C2410C` | `#FFFFFF` | `5.18:1` (AA ✓) | `3.70:1` / `3.43:1` |
| `6` | **Amber** | `#D97706` | `#0B0F17` | `6.02:1` (AA ✓) | `6.02:1` / `5.57:1` |
| `7` | **Emerald** | `#047857` | `#FFFFFF` | `5.48:1` (AA ✓) | `3.50:1` / `3.23:1` |

### 2.2 Deterministic Assignment & Rendering Rules
- **Server Hashing (`server/src/services/authService.ts`):** Compute a deterministic unsigned hash over `usernameLower` (e.g., sum of char codes weighted by `31` modulo `8`) and assign `AVATAR_COLORS[index]`. Demo accounts `Alex` (`#0D9488`) and `Maya` (`#2563EB`) receive distinct, immediately distinguishable swatches across two-tab demos.
- **Client Foreground Lookup (`client/src/lib/formatters.ts`):** Export `getAvatarTextColor(bgHex: string): '#0B0F17' | '#FFFFFF'` returning `'#0B0F17'` for `#0D9488` and `#D97706`, and `'#FFFFFF'` for all other swatches.
- **Avatar Anatomy:** Circular (`rounded-full shrink-0 inline-flex items-center justify-center font-semibold select-none ring-1 ring-white/10`), rendering the uppercase first letter of `username` (e.g., `A`, `M`).
  - Sidebar user footer: `h-8 w-8 text-xs` (`32×32px`).
  - Message stream (incoming sender header): `h-7 w-7 text-xs` (`28×28px`).
  - `PresencePopover` roster item: `h-6 w-6 text-[11px]` (`24×24px`).

### 2.3 Strict Semantic Accent Rules
Color NEVER acts as pure ornament; every chromatic pixel encodes one specific state paired with text or an icon:
- **Teal (`#0D6B63` / `#0F766E` / `#2DD4BF`):** Brand identity, own message bubbles, primary actions, active channel indicator, and keyboard focus rings.
- **Green (`#22C55E`):** Live online presence dots and the `2000ms` `"Back online"` reconnect confirmation wash (`bg-[#22C55E]/12 border-[#22C55E]/30 text-[#22C55E]`, `7.07:1`).
- **Amber (`#F59E0B`):** Reconnecting status, connecting dot, and `> 3000ms` Render cold-start notice (`bg-[#F59E0B]/12 border-[#F59E0B]/30 text-[#F59E0B]`, `7.50:1`).
- **Red (`#F87171`):** Validation errors, offline/failed message delivery, rate-limit feedback, and `> 2000` character counter overflow (`bg-[#F87171]/12 border-[#F87171]/30 text-[#F87171]`, `5.44:1`).

---

## 3. Typography, Spacing, Elevation, and Iconography Scale

### 3.1 Typography Ramp
Font family: `'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`. Avoid all-caps tracked eyebrow labels except a single compact section heading (`Channels`) in sentence/subtle small-caps weight only where hierarchy benefits.

| Role | Tailwind Classes | Size / Line Height | Weight | Numeric / Wrapping Rules |
| :--- | :--- | :--- | :--- | :--- |
| **Auth Page Title (`<h1>`)** | `text-2xl font-semibold tracking-tight text-[#F8FAFC]` | `24px / 32px` | `600` | Single `<h1>` per page |
| **Brand Wordmark / Room Header** | `text-base font-semibold text-[#F8FAFC]` | `16px / 24px` | `600` | `truncate` on room title |
| **Modal Title** | `text-base font-semibold text-[#F8FAFC]` | `16px / 24px` | `600` | Paired with `aria-labelledby` |
| **Message Body** | `text-sm leading-relaxed` | `14px / 21px` (`1.5`) | `400` | `whitespace-pre-wrap break-words` |
| **Form Inputs & Buttons** | `text-sm font-medium` | `14px / 20px` | `500` | Clear visible `<label>` |
| **Sidebar Room Item / Sender Name** | `text-[13px] font-medium leading-5` | `13px / 20px` | `500` | `truncate` on overflow |
| **Header Description / Typing Bar** | `text-xs text-[#94A3B8]` | `12px / 16px` | `400` | `truncate` on description |
| **Timestamps, Counters, Online Badges** | `text-[11px] font-medium tabular-nums` | `11px / 16px` | `500` | `tabular-nums` prevents horizontal clock jitter |

### 3.2 Spacing Rhythm & Border Radii
- **Spacing scale (`4px` / `8px` base):**
  - Micro gaps (`4px` / `gap-1`, `mt-1`): icon-to-label in pills, consecutive grouped message bubbles from same sender (`<= 3 min`).
  - Compact gaps (`8px` / `gap-2`, `px-2.5 py-2`): sidebar items, composer controls, avatar-to-bubble gutter.
  - Standard rhythm (`12px–16px` / `gap-3`, `p-4`, `mt-4`): header/composer padding, message list horizontal padding (`px-4 py-4`), distinct sender-group separation (`mt-4`).
  - Container padding (`24px` / `p-6`): auth cards and `CreateRoomModal` body.
- **Border radii (hierarchy-encoded, never pill-everything):**
  - `rounded-md` (`6px`): inline Retry/Dismiss action buttons, live slug preview chip, small count chips.
  - `rounded-lg` (`8px`): sidebar room rows, primary/secondary buttons, form inputs, composer textarea.
  - `rounded-xl` (`12px`): `LoginPage`/`RegisterPage` cards, `CreateRoomModal`, `PresencePopover`.
  - `rounded-2xl` (`16px`) with directional tails: own bubble `rounded-2xl rounded-br-sm`; incoming bubble `rounded-2xl rounded-bl-sm`.
  - `rounded-full`: user avatars, status indicator dots, `"● N online"` header pill, floating `"New messages ↓"` pill, `"Load older messages"` pill.

### 3.3 Dark-Surface Elevation Hierarchy & `z-index` Ladder
| Level | Surface & Border | Shadow | Assigned Components | `z-index` |
| :---: | :--- | :--- | :--- | :---: |
| **`L0`** | `bg-[#0B0F17]` | None | App root, `MessageList` viewport | `z-0` |
| **`L1`** | `bg-[#111827]` + `1px solid #263147` | None | `Sidebar`, `ChatHeader`, `MessageComposer`, Auth card | `z-10` |
| **`L2`** | `bg-[#1A2234]` + `1px solid #263147` | None | Incoming `MessageBubble`, text inputs, composer textarea | `z-10` |
| **`L3` Floating** | `bg-[#1A2234]` + `1px solid #263147` | `shadow-xl shadow-black/40` | `"New messages ↓"` pill (`z-20`), `PresencePopover` (`z-30`) | `z-20` / `z-30` |
| **`L4` Modal / Drawer** | `bg-[#111827]` or `bg-[#1A2234]` + `border-[#263147]` over `bg-black/60` backdrop | `shadow-2xl shadow-black/60` | `MobileDrawer` backdrop (`z-40`), `MobileDrawer` & `CreateRoomModal` (`z-50`) | `z-40` / `z-50` |

### 3.4 `lucide-react` Iconography Standard
Use `lucide-react` exclusively with uniform `strokeWidth={1.75}` (bump to `2` for `12px–14px` status micro-icons). Every decorative icon inside a labeled control MUST include `aria-hidden="true"`.

| Size | Class | Exact Icon Assignments |
| :---: | :--- | :--- |
| **`12px`** | `h-3 w-3` | Message delivery indicators (`Clock`, `Check`, `AlertCircle`), `"New messages"` `ArrowDown` |
| **`14px`** | `h-3.5 w-3.5` | Channel `Hash` (`#`), inline error icons, `RotateCw` (Retry), `X` (Dismiss) |
| **`16px`** | `h-4 w-4` | `Plus` (`+ New Room`), `Send` (Composer), `Users` (Online pill), `LogOut`, `ChevronDown`, `WifiOff`, `Loader2` |
| **`18px–20px`** | `h-5 w-5` | `Menu` (Mobile drawer trigger), `X` (Modal/drawer close), `MessageSquare` (Empty room / brand mark) |

---

## 4. Responsive Layout Blueprints and Breakpoints

PulseChat uses two clean breakpoint tiers—**Mobile (`< 768px`)** and **Desktop (`>= 768px`, Tailwind `md:`)**—inside a viewport-locked `h-dvh` shell with zero outer body scroll.

### 4.1 Desktop Layout (`>= 768px` — Verified at `1280×800` & `1440×900`)
```text
<div class="flex h-dvh w-full overflow-hidden bg-[#0B0F17] text-[#F8FAFC]">
┌──────────────────────────┬──────────────────────────────────────────────────────┐
│ <aside w-[260px]         │ <main flex-1 flex flex-col min-w-0 bg-[#0B0F17]>     │
│  bg-[#111827]            │   <header h-14 (56px) border-b border-[#263147]>     │
│  border-r #263147>       │     #general   Team updates        [● 2 online ▾]    │
│  ┌────────────────────┐  │   </header>                                          │
│  │ PulseChat ● Online │  │   <ConnectionBanner role="status" /> (conditional)   │
│  ├────────────────────┤  │   <section role="log" flex-1 overflow-y-auto px-4> │
│  │ Channels  [+ New]  │  │     [ Load older messages ]                          │
│  │ ▌# general      2  │  │     ── Today ──                                      │
│  │  # random       1  │  │     [A] Alex 14:02                                   │
│  │  # engineering     │  │         (incoming bubble max-w-[75%] #1A2234)        │
│  │  (flex-1 scroll)   │  │                   (own bubble max-w-[75%] #0D6B63)   │
│  ├────────────────────┤  │   </section>                                         │
│  │ [M] Maya  [Logout] │  │   <TypingIndicator h-6 (24px) shrink-0 px-4 />       │
│  └────────────────────┘  │   <form border-t border-[#263147] bg-[#111827] p-3>  │
│ </aside>                 │     [ auto-grow textarea 1-4 rows ]         [ Send ] │
└──────────────────────────┴──────────────────────────────────────────────────────┘
```

### 4.2 Mobile Layout (`< 768px` — Verified at `375×812`)
```text
┌───────────────────────────────────────┐   ┌───────────────────────────┐░░░░░░░░░
│ [☰ 44x44] # general      [● 2 ▾ 44h]  │   │ <MobileDrawer             │░dimmed░░
├───────────────────────────────────────┤   │  w-[280px] max-w-[85vw]   │░backdrop░
│ [ConnectionBanner when active]        │   │  role="dialog"            │░bg-black░
├───────────────────────────────────────┤   │  aria-modal="true">       │░/60░░░░░
│                                       │   │  PulseChat      [X 44x44] │░░░░░░░░░
│ [A] Alex 14:02                        │   │  Channels        [+ New]  │░░░░░░░░░
│     ┌─────────────────────────┐       │   │  ▌# general            2  │░░░░░░░░░
│     │ Incoming (max-w-[85%])  │       │   │   # random             1  │░░░░░░░░░
│     └─────────────────────────┘       │   │   # engineering           │░░░░░░░░░
│       ┌─────────────────────────┐     │   │                           │░░░░░░░░░
│       │ Own bubble (max-w-[85%])│     │   │  [M] Maya       [Logout]  │░░░░░░░░░
│       └─────────────────────────┘     │   └───────────────────────────┘░░░░░░░░░
├───────────────────────────────────────┤
│ ●●● Alex is typing...        (h-6)    │
├───────────────────────────────────────┤
│ [ Message #general... ]  [Send 44x44] │
└───────────────────────────────────────┘
```
- **Zero horizontal overflow:** Root uses `overflow-x-hidden`, main column uses `min-w-0`, room headers use `truncate`, and message bubbles enforce `max-w-[85%] md:max-w-[75%] break-words`.
- **Touch targets:** Mobile menu trigger, drawer close button, room rows, online presence button, and composer Send button enforce `min-h-[44px] min-w-[44px]` on `< 768px`.
- **Virtual keyboard hygiene:** Switching rooms focuses the composer on desktop (`>= 768px`) only—never auto-focus on mobile so the soft keyboard does not cover newly loaded messages.

---

## 5. Component Library Specifications and State Matrices

Every component below maps 1:1 to a locked file in `client/src/`. Shared reusable primitives:
- **Primary Button:** `inline-flex items-center justify-center gap-2 rounded-lg bg-[#0D6B63] px-4 py-2 text-sm font-medium text-[#FFFFFF] transition-colors hover:bg-[#0F766E] active:opacity-90 focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:opacity-50`
- **Secondary / Ghost Button:** `inline-flex items-center justify-center gap-2 rounded-lg border border-[#263147] bg-[#1A2234] px-3 py-2 text-sm font-medium text-[#F8FAFC] transition-colors hover:bg-[#232E45] focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:opacity-50`
- **Text Input:** `w-full rounded-lg border border-[#263147] bg-[#1A2234] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#8B9BB4] transition-colors focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:opacity-50` (append `border-[#F87171]` when `aria-invalid="true"`).

### 5.1 Auth Pages (`LoginPage.tsx` & `RegisterPage.tsx`)
- **Anatomy:** Centered single-column container (`min-h-dvh flex items-center justify-center bg-[#0B0F17] p-4`) with a crisp card (`w-full max-w-md rounded-xl border border-[#263147] bg-[#111827] p-6`). Top wordmark (`MessageSquare` `#2DD4BF` + `PulseChat`), `<h1>` heading, optional `authBanner` alert (`bg-[#F87171]/12 border-[#F87171]/30 text-[#F87171]`, `role="alert"`), form with explicit `<label htmlFor>` fields, primary CTA, and link switching `/login` ↔ `/register`.
- **`LoginPage.tsx` Quick Demo Section:** Separated by a hairline divider (`border-t border-[#263147] pt-4 mt-5`) labeled `"Quick Demo (Multi-Tab Ready)"` (shown when `VITE_ENABLE_DEMO_LOGIN !== 'false'`) with two side-by-side Secondary Buttons displaying deterministic `24px` avatars (`#0D9488` `A` + **Sign in as Alex**; `#2563EB` `M` + **Sign in as Maya**).
- **State Matrix:**
  - `Default`: Ready form; submit active.
  - `Hover` / `Focus-Visible`: Primary CTA `#0F766E`, demo buttons `#232E45`, `2px #2DD4BF` outline.
  - `Loading`: Submit + demo buttons disabled; inline `Loader2 animate-spin` + `"Signing in..."` / `"Creating account..."`; if pending `> 3000ms`, amber cold-start strip appears above form.
  - `Error`: Field-level `<p role="alert" className="text-xs text-[#F87171]">` linked via `aria-describedby` and `aria-invalid="true"`, or top generic banner (`"Invalid email or password"` on `401`, conflict field highlight on `409`).

### 5.2 Layout Chrome (`Sidebar.tsx`, `MobileDrawer.tsx`, `ConnectionBanner.tsx`)
- **`Sidebar.tsx` (`<aside aria-label="Chat rooms">`):**
  - Fixed `w-[260px]` on desktop (`hidden md:flex flex-col border-r border-[#263147] bg-[#111827]`), reused inside `MobileDrawer` on mobile.
  - **Top bar (`h-14 px-4 border-b border-[#263147]`):** `PulseChat` wordmark + compact socket status indicator dot (`#22C55E` `Online`, `#F59E0B` `Connecting...`/`Reconnecting`, `#F87171` `Offline`).
  - **Channels section (`flex-1 overflow-y-auto px-2 py-3`):** Header row (`Channels` in `text-xs font-medium text-[#94A3B8]` + `"+ New Room"` button `text-xs text-[#2DD4BF] hover:bg-[#232E45] rounded-md px-2 py-1`), vertical list of `RoomItem` buttons (or 4 skeleton rows while `roomsLoading`).
  - **Bottom user footer (`border-t border-[#263147] p-3 flex items-center justify-between gap-2`):** `32px` user avatar + truncated `username` + icon-only `LogOut` button (`h-10 w-10 min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0`, `aria-label="Log out"`, `hover:bg-[#232E45] hover:text-[#F87171]`).
- **`MobileDrawer.tsx`:**
  - Renders only when `isOpen` on `< 768px`. Backdrop: `fixed inset-0 z-40 bg-black/60` (click dismisses). Drawer panel: `fixed inset-y-0 left-0 z-50 flex w-[280px] max-w-[85vw] flex-col border-r border-[#263147] bg-[#111827] shadow-2xl shadow-black/60` with `role="dialog" aria-modal="true" aria-label="Chat rooms"`. Includes `44×44px` close button (`aria-label="Close channels menu"`), closes on `Escape` or room selection, and restores focus to `triggerRef`.
- **`ConnectionBanner.tsx` (`role="status"`):**
  - Compact non-blocking full-width strip (`px-4 py-1.5 text-xs font-medium border-b flex items-center justify-center gap-2`) positioned directly under `ChatHeader`:
    - Cold start (`> 3000ms` pending): `bg-[#F59E0B]/12 border-[#F59E0B]/30 text-[#F59E0B]` — `"Waking up server (free-tier cold start, ~15–30s)..."`.
    - Disconnected / Reconnecting: `bg-[#F59E0B]/12 border-[#F59E0B]/30 text-[#F59E0B]` — `WifiOff` icon + `"Connection lost — reconnecting..."`.
    - Back Online flash (`2000ms` auto-clear): `bg-[#22C55E]/12 border-[#22C55E]/30 text-[#22C55E]` — `Check` icon + `"Back online"`.
    - Idle / Healthy: returns `null` (0px height).

### 5.3 Room Modules (`RoomItem.tsx`, `CreateRoomModal.tsx`)
- **`RoomItem.tsx`:** Native `<button type="button" className="relative flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 min-h-[44px] md:min-h-[36px] text-[13px] font-medium transition-colors ...">`:
  - `Default`: `text-[#94A3B8] hover:bg-[#232E45] hover:text-[#F8FAFC]`, `Hash` icon `#8B9BB4`.
  - `Active` (`aria-current="page"`): `bg-[#1A2234] text-[#F8FAFC]` with a crisp **`3px` left accent bar** (`before:absolute before:left-0 before:inset-y-1.5 before:w-[3px] before:rounded-r before:bg-[#2DD4BF]`), `Hash` icon `#2DD4BF`.
  - `Focus-Visible`: `focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2`.
  - **Live Online Count Badge:** Rendered on the right **only when `onlineCount > 0`** (`rounded-md bg-[#232E45] px-1.5 py-0.5 text-[11px] tabular-nums text-[#94A3B8]`, green dot when active room or count > 0).
- **`CreateRoomModal.tsx`:**
  - Centered overlay (`fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4`), card `w-full max-w-md rounded-xl border border-[#263147] bg-[#1A2234] p-6 shadow-2xl shadow-black/60`, `role="dialog" aria-modal="true" aria-labelledby="create-room-title"`.
  - Inputs: `Room name` (`2–32` chars) + live slug preview chip (`#design-critique` in `text-xs font-medium text-[#2DD4BF] bg-[#0B0F17] border border-[#263147] rounded-md px-2 py-0.5`), optional `Description` (`0–160` chars).
  - States: `Loading` disables inputs & shows `"Creating..."`; `Error` renders inline `400` validation or `409` duplicate-slug banner (`role="alert" text-[#F87171]`) without closing modal; `Escape` or Cancel closes and returns focus to `"+ New Room"`.

### 5.4 Chat Modules (`ChatHeader.tsx`, `PresencePopover.tsx`, `MessageList.tsx`, `MessageBubble.tsx`, `TypingIndicator.tsx`, `MessageComposer.tsx`)
| Component | Visual Anatomy & Tailwind Pattern | State Matrix Highlights |
| :--- | :--- | :--- |
| **`ChatHeader.tsx`** | `<header className="relative flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#263147] bg-[#111827] px-3 md:px-4">`. Left: mobile `<button aria-label="Open channels menu">` (`md:hidden min-h-[44px] min-w-[44px]`), `#slug` (`text-base font-semibold text-[#F8FAFC]`), truncated description (`hidden sm:block text-xs text-[#94A3B8] truncate`). Right: `"● N online"` pill button (`aria-expanded`, `aria-haspopup="dialog"`). | `Hover`: pill `bg-[#232E45]`; `Active/Open`: pill `border-[#2DD4BF]/50 bg-[#232E45]`; `Loading`: neutral room placeholder bar. |
| **`PresencePopover.tsx`** | Anchored `absolute right-3 top-[60px] z-30 w-64 max-w-[calc(100vw-24px)] rounded-xl border border-[#263147] bg-[#1A2234] p-2 shadow-xl shadow-black/50`. Header `"Online in #<slug> (N)"` + scrollable list (`max-h-[280px] overflow-y-auto`), each row with `24px` avatar + `username` + muted `"(you)"` tag for current user. | Dismisses on outside click or `Escape`; empty fallback `"No one else online right now"`. |
| **`MessageList.tsx`** | `<div role="log" aria-live="polite" aria-relevant="additions" className="relative flex-1 overflow-y-auto px-4 py-4">`. Top `"Load older messages"` pill button (when `hasMoreOlder`), date dividers, grouped `MessageBubble` stream, and floating `"New messages ↓"` pill (`sticky bottom-3 mx-auto flex w-fit items-center gap-1.5 rounded-full bg-[#0D6B63] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] shadow-lg`). | `LoadingInitial`: 5 alternating left/right skeletons; `LoadingOlder`: top inline `Loader2` spinner (trigger disabled); `Empty`: calm centered icon + `#room` + description + CTA copy. |
| **`MessageBubble.tsx`** | **Own (right-aligned):** `ml-auto max-w-[85%] md:max-w-[75%] rounded-2xl rounded-br-sm bg-[#0D6B63] px-3.5 py-2 text-sm leading-relaxed text-[#FFFFFF]`, inline meta row (`text-[11px] tabular-nums text-[#CCFBF1]`) with timestamp + delivery icon. **Other (left-aligned):** `flex items-start gap-2.5 max-w-[85%] md:max-w-[75%]`, `28px` avatar (or `w-7 shrink-0` spacer when grouped), sender name (`text-[13px] font-medium text-[#F8FAFC]`) + timestamp (`text-[11px] tabular-nums text-[#94A3B8]`), bubble `rounded-2xl rounded-bl-sm border border-[#263147] bg-[#1A2234] px-3.5 py-2 text-sm leading-relaxed text-[#F8FAFC]`. Content uses `whitespace-pre-wrap break-words` (plain text only). | `sending`: subtle `opacity-85` + pulsing `Clock`; `sent`: full opacity + `Check`; `failed`: red sub-row (`text-xs text-[#F87171]`) showing `AlertCircle`, `errorMessage`, `"Retry"` button, and `"Dismiss"` button. |
| **`TypingIndicator.tsx`** | `<div aria-live="polite" aria-atomic="true" className="flex h-6 shrink-0 items-center gap-2 px-4 text-xs text-[#94A3B8]">`. Subscribes **exclusively** to `useChatStore((s) => s.typingByRoom[activeRoomId])`. | `0` typers: empty reserved `24px` space (zero layout shift); `1+` typers: 3-dot pulse (`bg-[#2DD4BF]` `h-1.5 w-1.5 rounded-full typing-dot`) + formatted text. |
| **`MessageComposer.tsx`** | `<form className="shrink-0 border-t border-[#263147] bg-[#111827] px-3 py-2.5 md:px-4">`. Flex row: auto-growing `<textarea rows={1}>` (`max-h-[104px]` ≈ 4 lines, then `overflow-y-auto`, `rounded-lg border border-[#263147] bg-[#1A2234] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#8B9BB4]`), optional right-aligned char counter, and `Send` primary button (`min-h-[44px] min-w-[44px] md:min-h-[40px]`). | `Default`: Send disabled only when blank or `> 2000` chars; `Offline`: stays interactive and short-circuits submit to retryable `failed` bubble; `>= 1600` chars: shows `tabular-nums` counter; `> 2000` chars: counter & border turn `#F87171`, Send disabled. |

---

## 6. Real-Time Messaging and Async Feedback Patterns

1. **Sender Message Grouping (`shouldGroupWithPrevious`):** Consecutive messages from the exact same `sender.id` separated by `<= 3 minutes` (on the same calendar day) collapse the avatar and sender-name header, tighten top margin to `mt-1` (`4px`), and keep an invisible `w-7 shrink-0` left spacer on incoming messages for clean column alignment. New sender groups or `> 3 minute` gaps use `mt-4` (`16px`).
2. **Date Dividers (`formatDateDivider`):** Centered horizontal rule (`flex items-center gap-3 my-4` with `h-px flex-1 bg-[#263147]`) holding a calm label (`text-[11px] font-medium text-[#8B9BB4]`): `"Today"`, `"Yesterday"`, or localized calendar date (e.g., `"Dec 7, 2026"`).
3. **Optimistic Delivery States & Retry:**
   - `sending`: Local bubble appended immediately with `Clock` icon (`h-3 w-3 text-[#CCFBF1] animate-pulse`).
   - `sent`: Reconciled on server `ack` or `message:new` into canonical `(createdAt, id)` order with crisp `Check` icon (`h-3 w-3 text-[#CCFBF1]`).
   - `failed`: Triggered by `ack({ ok: false })`, `10_000ms` `TIMEOUT`, `RATE_LIMITED`, or offline short-circuit. Renders below the bubble: `AlertCircle` (`#F87171`) + specific reason (e.g., `"Offline — click Retry once reconnected"`, `"Rate limit — wait a moment"`, `"Failed to send"`) + clickable **Retry** (reuses exact original `clientMessageId`) and **Dismiss** controls.
4. **Offline Composer Behavior:** Never disable the textarea or Send button solely because the socket is disconnected. Submitting offline bypasses `socket.emit` (preventing hidden Socket.io `sendBuffer` surprise replays) and immediately creates a retryable `failed` bubble so user intent stays visible and explicitly controlled.
5. **Smart Auto-Scroll & `"New messages ↓"` Pill:** Auto-scroll to bottom on incoming `message:new` **only** when within `120px` of bottom (`scrollHeight - scrollTop - clientHeight <= 120`, or `message.sender.id === currentUser.id`). When scrolled further up, hold reading position steady and display the floating `"New messages ↓"` pill; clicking scrolls smoothly to bottom and clears the pill.
6. **Jump-Free Upward Pagination (`beforeCursor`):** When `hasMoreOlder === true`, display `"Load older messages"` at the top of `MessageList` (also triggered within `40px` of top with debounce). Show compact inline spinner while `loadingOlder === true`, disable repeat fetches, capture `prevScrollHeight` + `prevScrollTop` before prepend, and restore `scrollTop = el.scrollHeight - prevScrollHeight + prevScrollTop` in `useLayoutEffect`.
7. **Skeleton & Empty States:**
   - **Auth Boot Hydrating:** Centered full-screen `PulseChat` mark + spinner on `#0B0F17`.
   - **Sidebar Loading (`roomsLoading`):** 4 animated skeleton bars (`h-8 rounded-lg bg-[#1A2234] animate-pulse`).
   - **Messages Loading (`loadingInitial`):** 5 alternating left/right message bubble skeletons (`bg-[#1A2234]` / `bg-[#0D6B63]/30`, varying widths `40%–65%`).
   - **Empty Room (`items.length === 0 && !loadingInitial`):** Centered calm block with `48px` `#1A2234` icon badge (`Hash` in `#2DD4BF`), `#room-slug` heading, room description, and `"No messages yet. Start the conversation!"`.
8. **Connection & Cold-Start Banners:**
   - Pending initial auth/rooms request `> 3000ms` → amber cold-start wake-up banner.
   - Socket `disconnect` / `connect_error` → amber `"Connection lost — reconnecting..."` strip.
   - Reconnect + `afterCursor` backfill complete → `2000ms` green `"Back online"` flash, then unmount.
9. **Character Counter Thresholds:** Hidden below `1600` characters; appears cleanly at `>= 1600` (`text-[11px] tabular-nums text-[#8B9BB4]`, e.g., `1840 / 2000`); turns `#F87171` and disables Send above `2000`.
10. **Typing Indicator Formatting (`formatTypingBanner`):** Excludes `currentUser.id`:
    - `0` others → `""` (empty reserved `24px` bar)
    - `1` other → `"Maya is typing..."`
    - `2` others → `"Alex and Maya are typing..."`
    - `3` others → `"Alex, Maya, and 1 other are typing..."`
    - `4+` others → `"Alex, Maya, and N others are typing..."`

---

## 7. Accessibility, Keyboard Navigation, and Motion Standards

- **Document & Landmarks:** `<html lang="en">`, unique `<title>PulseChat</title>`, semantic `<aside aria-label="Chat rooms">`, `<main>`, `<header>`, and `<form>` for composer and auth screens. Never wrap actions in clickable `<div>`/`<span>`—use native `<button type="button|submit">` and `<a href>`.
- **ARIA Live Regions:**
  - `MessageList`: `role="log" aria-live="polite" aria-relevant="additions"`.
  - `TypingIndicator`: `aria-live="polite" aria-atomic="true"`.
  - `ConnectionBanner`: `role="status"`.
  - Form & auth error messages: `role="alert"` paired with `aria-invalid="true"` and `aria-describedby`.
- **Keyboard Operation & Focus Rings:**
  - Every interactive element MUST expose `focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2` (`10.30:1` on canvas / `9.53:1` on sidebar). Never apply `outline-none` without this replacement.
  - Full keyboard coverage: `Tab`/`Shift+Tab` logical visual order; `Enter` submits composer (or activates focused button); `Shift+Enter` inserts newline in composer; `Escape` closes `CreateRoomModal`, `MobileDrawer`, and `PresencePopover`.
- **Modal & Drawer Focus Management:** `CreateRoomModal` and `MobileDrawer` MUST set `role="dialog" aria-modal="true"`, move focus inside on open, trap `Tab` within the dialog, close on `Escape` or backdrop click, and restore focus to the invoking trigger button on close.
- **Accessible Names & Touch Targets:** All icon-only buttons (`Open channels menu`, `Close channels menu`, `Send message`, `Log out`, `Close modal`) require explicit `aria-label`; decorative `lucide-react` glyphs take `aria-hidden="true"`. Mobile interactive controls enforce `>= 44×44px` hit areas.
- **Motion & Reduced Motion:** Restrict animations to responsive transitions (`150ms–200ms ease-out` on hover/drawer/modal), skeleton `animate-pulse`, and the subtle `typing-dot` pulse. `client/src/index.css` globally enforces `@media (prefers-reduced-motion: reduce)` so animations and smooth scroll disable cleanly for sensitive users.
- **Plain-Text XSS Rendering:** Render all user-supplied text (`room.name`, `room.description`, `message.content`, `user.username`) strictly as React text nodes with `whitespace-pre-wrap break-words` on messages. **`dangerouslySetInnerHTML` is strictly forbidden.**

---

## 8. Implementation Guardrails and UI Scope Exclusions

### 8.1 Styling & Library Freeze
- **Allowed:** Pure Tailwind CSS, custom properties in `client/src/index.css`, and `lucide-react`.
- **Strictly Forbidden Without Explicit User Approval:**
  - External UI component kits: **MUI, Chakra UI, Ant Design (AntD), shadcn/ui**.
  - Unlisted styling/primitive packages: `@radix-ui/*`, `class-variance-authority`, `clsx`, `tailwind-merge`, `framer-motion`, or CSS-in-JS libraries.
  - Unauthorized themes, extra hex tokens outside the 16 core tokens + 8 avatar swatches, or neon-glow/glassmorphism decoration.

### 8.2 Deferred P1 Stretch Visual Features (Locked Out Until Post-Sprint 7 QA Sign-Off)
- **Light Mode toggle** (dark mode is the sole P0 theme).
- **Sidebar per-room unread message count badges** (only live `onlineCount` appears on `RoomItem` in P0).
- **Edit / Delete own message** inline hover menus and `"edited"`/`"deleted"` bubble states.

### 8.3 Hard Out-of-Scope UI Elements (Strictly Forbidden During Sprints 1–7)
Do NOT render placeholders, disabled buttons, or dead controls for any of the following:
- Emoji pickers or message reaction bars.
- Threaded reply panels or `@mentions` autocomplete popovers.
- Per-user read-receipt double-checks or `"Seen by..."` avatar stacks.
- File, image, audio, or video attachment/paperclip upload buttons or link preview cards.
- Message search bars or global command palettes.
- Private/password room lock badges, invite-code modals, or admin kick/ban menus.
- 1:1 Direct Message (DM) sidebar lists.
- Voice/video call triggers or browser push-notification toggles.
