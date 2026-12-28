# Kivo

Kivo is a local-first messaging app with **chat, voice notes, presence, follow, audio/video calls, and group chat**. The frontend is a **Nuxt 4** application that talks to a separately-hosted **Axum (Rust)** backend through a **Nitro proxy**, stores chats/messages in **IndexedDB** per user, and uses **Socket.IO** for real-time events.

This document covers everything a new developer needs to understand, run, and extend the app.

---

## Table of Contents

1. [Overview & Architecture](#overview--architecture)
2. [Tech Stack](#tech-stack)
3. [Project Structure](#project-structure)
4. [Environment Variables](#environment-variables)
5. [Running Locally](#running-locally)
6. [Deployment](#deployment)
7. [Pages](#pages)
8. [Components](#components)
9. [Composables](#composables)
10. [Utilities](#utilities)
11. [HTTP API Contract](#http-api-contract)
12. [WebSocket Events](#websocket-events)
13. [Data Storage (IndexedDB)](#data-storage-indexeddb)
14. [Key Architecture Decisions](#key-architecture-decisions)
15. [Common Development Tasks](#common-development-tasks)
16. [Known Issues & Constraints](#known-issues--constraints)
17. [Glossary](#glossary)
18. [Support & Contributing](#support--contributing)

---

## Overview & Architecture

### The big picture

```
┌──────────────┐     HTTPS     ┌───────────────┐   HTTPS    ┌──────────────┐
│   Browser    │ ◄────────────► │  Nitro /      │ ◄────────► │  Axum (Rust) │
│  (Nuxt app)  │  /api/*       │  Workers      │            │   backend    │
└──────┬───────┘               └───────────────┘            └──────────────┘
       │                                                        ▲
       │    Socket.IO (WSS, direct)                             │
       └────────────────────────────────────────────────────────┘

       │    PeerJS (WebRTC signaling + media, direct)
       └────────────────────────────────────────────────────────┘
```

### Three key properties

1. **Local-first chat.** Every chat and message is stored locally in **IndexedDB** (per user). Sending is optimistic: the message appears immediately, then a Socket.IO ack updates its status. On reconnect, `GET /api/messages?since=…` fills in anything missed.

2. **The backend is hidden behind a proxy.** All HTTP calls go to the **same origin** (`/api/*`) and are forwarded by Nitro (`server/api/[...].ts`) to the Axum backend. The browser never sees the backend URL, and the proxy adds a shared secret header (`x-proxy-secret`) that the backend requires.

3. **Real-time via Socket.IO, media via WebRTC.** Socket.IO is used for messages, typing, presence, and call signaling. Actual audio/video flows through **PeerJS / WebRTC**, using **Cloudflare TURN** for NAT traversal.

### Data flow at a glance

```
User taps "Send"
  → useMessenger.send(chat, body)
    → useChatStore.addOutgoing()          // writes to IndexedDB, status='sending'
    → socket.emit('message:send', ...)
      ← ack { ok: true, created_at }      // store sets status='sent'
  ← recipient emits 'message:delivered'   // store sets status='delivered'
  ← recipient emits 'message:viewed'      // store sets status='viewed'
```

---

## Tech Stack

| Layer       | Technology                                                        |
| ----------- | ----------------------------------------------------------------- |
| Framework   | **Nuxt 4** (`ssr: true`)                                          |
| Language    | TypeScript                                                        |
| UI          | **Tailwind CSS v4** (`@theme` tokens, `@utility` components)      |
| Icons       | `@nuxt/icon` + `@iconify-json/lucide`                             |
| Local DB    | **IndexedDB** (`app/utils/indexeddb.ts`)                          |
| Voice blobs | IndexedDB (`kivo-voice-notes`, `app/utils/voiceNoteDb.ts`)        |
| Real-time   | `socket.io-client`                                                |
| Calls       | **PeerJS** (WebRTC)                                               |
| Voice notes | `MediaRecorder` + WebCodecs re-encode, `webm-muxer`, `mediabunny` |
| Validation  | `libphonenumber-js`                                               |
| Deployment  | Cloudflare Workers (Nitro `cloudflare_module` preset)             |

---

## Project Structure

```
zuby012-kivo/
├── nuxt.config.ts                 # Nuxt config, Tailwind, routeRules (COOP/COEP)
├── package.json
├── tsconfig.json
├── app/
│   ├── app.vue                    # Root: NuxtLayout + NuxtPage + VoiceCallOverlay
│   ├── assets/css/main.css        # Tailwind theme + custom utilities
│   ├── components/
│   │   ├── AppLogo.vue
│   │   ├── app/                   # BottomNav, Sidebar, Topbar
│   │   ├── auth/                  # LoginForm, RegisterForm, OtpInput, etc.
│   │   ├── chat/                  # Composer, Conversation, Message, Row, ...
│   │   ├── icon/                  # Apple, Google, Logout SVGs
│   │   ├── profile/               # Header, Actions, FollowButton, FollowList, ...
│   │   ├── skeleton/              # Loading skeletons
│   │   ├── ui/                    # Avatar, Divider
│   │   └── voice/                 # CallOverlay, VoiceDevicePicker
│   ├── composables/
│   │   ├── useAPI.ts
│   │   ├── useAudioDevices.ts
│   │   ├── useAuth.ts
│   │   ├── useChatStore.ts
│   │   ├── useCountdown.ts
│   │   ├── useIsDesktop.ts
│   │   ├── useLastLogin.ts
│   │   ├── useMessenger.ts
│   │   ├── usePresence.ts
│   │   ├── useRingtone.ts
│   │   ├── useTyping.ts
│   │   ├── useVoiceCall.ts
│   │   └── useVoiceNote.ts
│   ├── layouts/
│   │   ├── default.vue            # Sidebar + Topbar + BottomNav (authenticated)
│   │   └── plain.vue              # Minimal layout (auth callback, terms, etc.)
│   ├── middleware/
│   │   └── auth.ts                # Redirects to /login if no valid session
│   ├── pages/
│   │   ├── index.vue              # Chat list + conversation (main screen)
│   │   ├── login.vue, register.vue, verify.vue
│   │   ├── forgot-password.vue, banned.vue, appeal.vue
│   │   ├── privacy.vue, terms.vue
│   │   ├── search.vue             # User search
│   │   ├── auth/callback.vue      # OAuth callback
│   │   ├── profile/
│   │   │   ├── index.vue          # Own profile
│   │   │   ├── edit.vue           # Edit profile (placeholder)
│   │   │   └── [id]/
│   │   │       ├── index.vue      # Other user's profile
│   │   │       ├── followers.vue
│   │   │       └── following.vue
│   │   └── groups/new.vue         # Create group (planned)
│   ├── plugins/
│   │   ├── messenger.client.ts    # Watches user, starts/stops socket + syncs
│   │   └── voice.client.ts        # Registers PeerJS, cleanup on unload
│   ├── types/chat.ts
│   └── utils/
│       ├── chat.ts                # formatChatTime, formatDayLabel
│       ├── errors.ts              # apiErrorMessage
│       ├── indexeddb.ts           # IndexedDB wrapper
│       ├── user.ts                # displayName
│       ├── validators.ts          # Form validation helpers
│       ├── callSignals.ts         # Event bus for call:signal relay
│       └── voiceNoteDb.ts         # Voice note blob storage
├── public/robots.txt
└── server/api/[...].ts            # Nitro proxy → Axum backend
```

---

## Environment Variables

All env vars are read via **Nuxt runtime config**. See `nuxt.config.ts` and `server/api/[...].ts`.

### Build-time (evaluated at `nuxt build` / `nuxt dev`)

| Variable       | Default                 | Purpose                                        |
| -------------- | ----------------------- | ---------------------------------------------- |
| `API_BASE`     | `http://localhost:8080` | Fallback value for `runtimeConfig.apiBase`     |
| `PROXY_SECRET` | `your-secret-key`       | Fallback value for `runtimeConfig.proxySecret` |

> These are only used if the runtime `NUXT_*` equivalents aren't set. Prefer the runtime vars below.

### Runtime (evaluated per-request on Cloudflare Workers)

| Variable                 | Where it maps                    | Purpose                                                                                                                                                                                                        |
| ------------------------ | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NUXT_API_BASE`          | `runtimeConfig.apiBase`          | **Backend base URL** (e.g. `https://api.yourdomain.com`). Must be a **hostname, not an IP** — Cloudflare Workers refuse to fetch IP literals (error code 1003).                                                |
| `NUXT_PROXY_SECRET`      | `runtimeConfig.proxySecret`      | Shared secret for `x-proxy-secret` header. Must match the value the Axum backend expects.                                                                                                                      |
| `NUXT_PUBLIC_SOCKET_URL` | `runtimeConfig.public.socketUrl` | **Socket.IO URL** the browser dials directly. Use **`https://`** (socket.io auto-upgrades to `wss://`). No trailing slash, no `/socket.io` suffix. **Must NOT point at the Worker** — the Worker is HTTP-only. |
| `PORT`                   | —                                | Local dev only. Default `3000`.                                                                                                                                                                                |

### Setting runtime vars on Cloudflare Workers

```bash
npx wrangler secret put NUXT_API_BASE
npx wrangler secret put NUXT_PROXY_SECRET
npx wrangler secret put NUXT_PUBLIC_SOCKET_URL
```

Secrets take effect on the next request; no rebuild needed.

### ⚠️ Common deployment pitfall

If `NUXT_PUBLIC_SOCKET_URL` is unset, `useMessenger.start()` falls back to `http://localhost:8080` — this **silently produces connection timeouts and confusing errors**. Always verify with `npx wrangler secret list` and view the deployed page source: `socketUrl` is serialized into the `__NUXT__` payload so you can inspect the actual value.

---

## Running Locally

```bash
# Install
npm install

# Start dev server (default http://localhost:3000)
npm run dev
```

Create a `.env` (or `.env.local`) in the project root:

```env
API_BASE=http://localhost:8080
PROXY_SECRET=your-local-secret
NUXT_PUBLIC_SOCKET_URL=http://localhost:8080
```

The backend must be running at `API_BASE` and must accept `x-proxy-secret: <PROXY_SECRET>`.

### Useful scripts

| Script                | What it does                                                                          |
| --------------------- | ------------------------------------------------------------------------------------- |
| `npm run dev`         | Nuxt dev server with HMR                                                              |
| `npm run build`       | Production build                                                                      |
| `npm run preview`     | Serve production build locally                                                        |
| `npm run generate`    | Static site generation (not used; app is SSR)                                         |
| `npm run postinstall` | Runs `nuxt prepare` — **needed after modifying `nuxt.config.ts`** to regenerate types |

---

## Deployment

The app is deployed to **Cloudflare Workers** using Nitro's `cloudflare_module` preset.

### Prerequisites

- Cloudflare account
- `wrangler` installed (`npm install -D wrangler`)

### `nuxt.config.ts` requirements

```ts
export default defineNuxtConfig({
  compatibilityDate: "2025-07-17", // >= 2025-07-17 required for Cloudflare presets
  nitro: {
    preset: "cloudflare_module",
    cloudflare: { deployConfig: true, nodeCompat: true },
  },
  routeRules: {
    "/**": {
      headers: {
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "require-corp",
      },
    },
  },
});
```

The `COOP` / `COEP` headers are set for compatibility with things like `SharedArrayBuffer` if you ever need it, and are harmless otherwise.

### `wrangler.jsonc` (project root)

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "kivo",
  "compatibility_date": "2025-07-17",
  "observability": { "enabled": true },
}
```

Do **not** add `main` or `assets` — Nitro generates them at build time.

### Deploy

```bash
npx wrangler login
npx wrangler secret put NUXT_API_BASE       # paste backend hostname
npx wrangler secret put NUXT_PROXY_SECRET   # paste shared secret
npx wrangler secret put NUXT_PUBLIC_SOCKET_URL  # paste socket.io URL (https://...)
npm run deploy                              # nuxt build + wrangler deploy
```

### Proxy behavior on Cloudflare

`server/api/[...].ts` forwards all `/api/*` requests to `API_BASE` with these adjustments:

- **`Host` header is rewritten** to the target's host (Cloudflare's edge at Render routes by `Host`).
- **`cf-*` headers are stripped** from the outbound request (Render rejects them with 403).
- **`x-proxy-secret`** and **`x-real-ip`** are added (client can't override).
- **`Set-Cookie` headers are forwarded individually** (refresh cookie from login/refresh).
- **`content-encoding` and `content-length` are stripped** from the response (Workers' `fetch` already decompresses).

---

## Pages

### `/` — `pages/index.vue`

**The main screen.** Chat list + conversation view.

- Loads chats from IndexedDB via `useChatStore.load()`.
- On desktop, shows sidebar + list + conversation in one view.
- On mobile, shows the list first; tapping a chat slides to the conversation.
- Wires `messenger.send`, `messenger.sendVoice`, `messenger.notifyViewed`, `messenger.sendTyping` / `stopTyping`.
- Reads `?chat=<id>` query param (set by profile pages and search after creating a direct chat) and selects that chat automatically.

### `/login` — `pages/login.vue`

Login page with OAuth (Apple / Google) + email/password.

- Uses `layout: false` (own full-screen layout).
- On mobile: shows OAuth buttons first; tapping "Continue with email" reveals the form.
- On desktop: two-column layout (Welcome sidebar + auth panel).
- `submit()` calls `POST /api/auth/login`, stores session via `setSession`, then `navigateTo('/')`.

### `/register` — `pages/register.vue`

Registration with full form validation (username, email, phone, password with rules). Same layout pattern as `/login`.

- Validates client-side with `validateUsername`, `validateEmail`, `validatePhone`, `passwordRules`.
- `POST /api/auth/register`, then auto-login with `POST /api/auth/login` if the register response didn't include a session.
- Auto-login on success.

### `/verify` — `pages/verify.vue`

OTP verification screen after registration.

- `POST /api/otp/request` to send the code.
- `POST /api/otp/verify` with `{ code }` to confirm.
- On success, `refresh()` to pick up the updated `email_verified`/`phone_verified` flags, then `navigateTo('/')`.
- Uses `useCountdown` for the resend cooldown.

### `/auth/callback` — `pages/auth/callback.vue`

Handles the OAuth redirect from the backend. Supports three backend shapes:

- **`?access_token=<jwt>`** — decodes, resolves user, sets session.
- **Refresh cookie set** — calls `refresh()` to exchange it.
- **`?code=<one-time-code>`** — exchanges via `POST /api/auth/oauth/exchange`.

All three are tried in order; the first that succeeds navigates to the `redirect` query (or `/`).

### `/search` — `pages/search.vue`

User search by username or phone.

- Debounced `GET /api/user/search/users?q=<text>` (300ms, drops out-of-order responses via `requestSeq`).
- Filters out the current user from results.
- Tapping a result navigates to `/profile/<id>`.
- Has a "New group" link to `/groups/new`.

### `/profile` — `pages/profile/index.vue`

Own profile view (uses `useAuth().user`).

- Displays header, about (from `GET /api/user/:id`), options menu with Logout.
- Loads counts (followers, following, posts) from `GET /api/user/:id`.
- **Does NOT show follow button** (you can't follow yourself).
- `onLogout` clears session and navigates to `/login`.

### `/profile/[id]/index.vue` — Other user profile

Displays another user's profile.

- Calls `GET /api/user/:id` to load profile data.
- Shows **Follow / Following** button, **Chat** button, **Voice call**, **Video call** buttons when the viewer isn't self.
- `isSelf` comes from the profile response `is_self` field (per-caller, computed by the backend).
- `online` state comes from `usePresence().isOnline(userId)`.
- Chat button creates a direct chat (`createDirectChat`) then navigates to `/?chat=<id>`.
- Follow button optimistically updates counts, then reconciles with backend response `{ is_following, followers_count }`.

### `/profile/[id]/followers` and `/following`

Cursor-paginated follower/following lists.

- Uses `FollowList.vue` component with `mode: 'followers' | 'following'`.
- Cursor-based infinite scroll via `IntersectionObserver` + `next_cursor` from backend.
- Each row has its own follow/unfollow button.
- Tapping a row navigates to that user's profile.

### `/profile/edit` — placeholder

Simple "coming soon" page. Exists so `/profile/edit` doesn't fall through to `[id].vue` (would send `id="edit"` to `GET /api/user/edit` → UUID parse error).

### `/groups/new` — Create group

- Group name input + member search (reuses user search endpoint).
- Tapping a result toggles membership in the `members` array.
- `POST /api/groups` with `{ name, member_ids }`, then `createGroupChat` locally, then navigate to `/?chat=<id>`.

### `/banned` — `pages/banned.vue`

Shown when `useAuth.is_banned()` is true. Static ban details with an Appeal button. Uses `layout: false`.

### `/forgot-password`, `/appeal` — empty placeholders

Not yet implemented.

### `/privacy`, `/terms` — placeholder text pages

Uses `layout: 'plain'`. Replace text when legal documents are ready.

---

## Components

### `app/components/app/` — App chrome

| Component       | Purpose                                                                              |
| --------------- | ------------------------------------------------------------------------------------ |
| `Sidebar.vue`   | Desktop left nav (Chats, Calls, Communities, Settings) + user profile link at bottom |
| `Topbar.vue`    | Desktop search bar (links to `/search`) + notification bell                          |
| `BottomNav.vue` | Mobile bottom nav (Chats, Calls, Communities, Profile)                               |

### `app/components/auth/` — Auth form primitives

| Component           | Purpose                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------- |
| `Backdrop.vue`      | Decorative full-screen gradient backdrop for auth pages                                                        |
| `ErrorMessage.vue`  | Error banner with `role="alert"`                                                                               |
| `Field.vue`         | Labeled input with error/invalid states                                                                        |
| `Gate.vue`          | `ClientOnly` wrapper that shows a skeleton until user data loads                                               |
| `LegalLinks.vue`    | Privacy/Terms links                                                                                            |
| `LoginForm.vue`     | Email/phone/username + password form                                                                           |
| `OAuthButton.vue`   | Apple / Google OAuth button (navigates to `/api/auth/apple` or `/api/auth/google`), preserves `redirect` query |
| `OtpInput.vue`      | 6-digit OTP input with paste, arrow-key, and backspace handling                                                |
| `Panel.vue`         | Auth page card container (different styles for mobile vs desktop)                                              |
| `PasswordRules.vue` | Live password requirements checklist                                                                           |
| `RegisterForm.vue`  | Full registration form with live validation                                                                    |
| `SwitchPrompt.vue`  | "Don't have an account? Sign up" text + link                                                                   |
| `Welcome.vue`       | Desktop sidebar copy on auth pages                                                                             |

### `app/components/chat/` — Chat UI

| Component             | Purpose                                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| `Composer.vue`        | Message input + send/record button (mic appears when empty, send when text present)             |
| `Conversation.vue`    | Conversation view: header, message list, composer                                               |
| `Filters.vue`         | Chat list filter tabs (All, Unread, Groups, Direct)                                             |
| `List.vue`            | Chat list with search + filters + empty/error/loading states                                    |
| `Message.vue`         | Single message bubble (text, image, voice, status dot, retry on failure)                        |
| `Row.vue`             | Single chat row in the list (avatar, name, preview, unread badge, typing indicator, status dot) |
| `TypingIndicator.vue` | Animated "...typing" text that reveals char-by-char                                             |
| `LinkifiedText.vue`   | Renders URLs and emails as clickable links                                                      |

### `app/components/profile/` — Profile UI

| Component          | Purpose                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------- |
| `About.vue`        | "About Me" card with edit link and joined date                                                          |
| `Actions.vue`      | Chat / Voice call / Video call buttons (3-column grid)                                                  |
| `FollowButton.vue` | Follow / Following toggle button with loading state                                                     |
| `FollowList.vue`   | Cursor-paginated follower/following list with per-row follow buttons                                    |
| `Header.vue`       | Profile header: avatar, name, presence dot, stats (Posts/Followers/Following — clickable to list pages) |
| `Options.vue`      | Account menu (Edit Profile, Settings, Privacy, Help) + Logout                                           |
| `SafetyTip.vue`    | Security tip card (desktop only)                                                                        |

### `app/components/voice/` — Voice/video call UI

| Component               | Purpose                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------ |
| `CallOverlay.vue`       | Full-screen overlay for calls. Shows calling / ringing / active / error states. Minimizable to a pill. |
| `VoiceDevicePicker.vue` | Bottom sheet with mic and speaker pickers (speaker only on Chrome/Edge desktop)                        |

### `app/components/skeleton/` — Loading skeletons

| Component      | Purpose                                    |
| -------------- | ------------------------------------------ |
| `Block.vue`    | Base animated pulse block                  |
| `ChatList.vue` | Chat list skeleton                         |
| `ChatRow.vue`  | Chat row skeleton                          |
| `Chats.vue`    | Full chat view skeleton (mobile + desktop) |
| `Profile.vue`  | Profile skeleton                           |

### `app/components/ui/` — Shared UI primitives

| Component     | Purpose                                                  |
| ------------- | -------------------------------------------------------- |
| `Avatar.vue`  | Image or initial-in-a-circle avatar, optional online dot |
| `Divider.vue` | Horizontal divider with optional label                   |

### `app/components/icon/`

`Apple.vue`, `Google.vue`, `Logout.vue` — inline SVG icons.

---

## Composables

### `useAuth.ts` — Session & JWT

**State (shared via `useState`):**

- `user: Ref<User | null>` — current user
- `access_token: Ref<string | null>` — JWT (in memory only, never persisted)

**Methods:**

- `tokenValid(skewSeconds = 30): boolean` — decodes JWT exp claim (base64url with padding fix) and checks if the token is still valid
- `is_banned(): boolean` — true if `banned_at` is set and `banned_until` is null or in the future
- `setSession(res: AuthResponse): void` — sets both `user` and `access_token`
- `refresh(): Promise<boolean>` — `POST /api/auth/access-token` with cookie; sets session on success. Deduplicated (one in-flight request at a time).
- `ensureSession(): Promise<boolean>` — if `tokenValid()`, returns true; otherwise calls `refresh()`
- `logout(): Promise<void>` — `POST /api/auth/logout`, clears session
- `isVerified: ComputedRef<boolean>` — `email_verified || phone_verified`

### `useAPI.ts` — Authenticated fetch

```ts
const api = useApi();
await api<User>("/api/user/123");
await api("/api/follow/456", { method: "POST" });
```

- Ensures session before each request (`ensureSession()`); redirects to `/login` if not authenticated.
- Adds `Authorization: Bearer <access_token>` header.
- On 401, tries `refresh()` once and retries the call.
- Throws on error (caller catches).

### `useChatStore.ts` — Chat & message store

The heart of the app. Everything chat-related goes through here.

**State (via `useState`):**

- `chats: Ref<Chat[]>` — all chats for the current user
- `status: Ref<'idle'|'loading'|'ready'|'error'>`
- `openChatId: Ref<string | null>` — the currently open chat
- `messages: Ref<Message[]>` — messages of the open chat
- `messagesStatus: Ref<'idle'|'loading'|'ready'|'error'>`

**Reading:**

- `load()` — reads all chats from IndexedDB → `chats.value`
- `openChat(id)` — sets `openChatId`, loads messages, marks unread = 0
- `refreshChats()` / `refreshMessages()` — internal, re-read from IDB

**Writing:**

- `findOrCreateChat(kind, remoteId, name, image): Promise<chatId>` — creates the chat row if missing, returns its local id
- `createDirectChat({ remote_id, name, image }): Promise<chatId>` — for the "new chat" flow
- `addOutgoing(chatId, body): Promise<Message>` — inserts a `'sending'` message + updates chat preview
- `addOutgoingVoice(chatId, blob, mime, durationMs): Promise<Message>` — same for voice notes (also stores blob)
- `saveMessage(chatId, msg, unreadIncrement, opts?)` — low-level insert; returns `false` if duplicate
- `receive(incoming, opts?)` — inserts an incoming text message (from socket `message:new` or sync)
- `receiveVoice(incoming, opts?)` — inserts an incoming voice note + stores blob

**Status updates:**

- `setStatus(id, status, createdAt?, opts?)` — updates message status with monotonic progression guard (sent → delivered → viewed)
- `markDelivered(ids)` — batch update to delivered
- `markViewed(ids)` — batch update to viewed
- `pendingOutgoing()` — returns `'sending'` messages (used by `flushPending`)
- `pendingDeliveredIds()` — returns `'received'` messages from others (used by `flushDelivered`)
- `pendingViewedIds(chatId)` — returns non-viewed messages in a chat from others

**Sync:**

- `syncMessages()` — `GET /api/messages?since=lastSyncedAt`, processes `{ messages, status_updates }` from server, updates `lastMessageSyncedAt` to the newest received message's timestamp. Deduplicated via `syncInFlight`.

**Misc:**

- `directContactIds()` — list of `remote_id`s for direct chats (used for presence subscribe)
- `getOpenChatId()` — current open chat id
- `reset()` — clears all state (on logout)

### `useMessenger.ts` — Socket.IO connection

Module-level socket (singleton). Exposes:

- `start()` — creates socket if not connected. Registers all listeners. Fetches TURN credentials, connects to PeerJS.
- `stop()` — disconnects, clears presence, unwatches presence watcher
- `send(chat, body)` — optimistic send. Writes to IDB (`addOutgoing`) then emits `message:send` with timeout ack.
- `sendVoice(chat, blob, durationMs)` — same for voice notes. Emits `voice:send`.
- `retry(message)` — retries a failed message
- `notifyViewed(chatId)` — scans pending viewed ids for that chat and emits `message:viewed`
- `sendTyping(chat)` / `stopTyping(chat)` — emits `typing` start/stop
- `notifyOffline()` — emits `presence:offline` (call on tab unload)
- `subscribePresence()` — emits `presence:subscribe` with current direct contact ids

**On connect:** `flushPending()`, `syncMessages()`, `flushDelivered()`, `notifyViewed` for the open chat, `subscribePresence()`.

**On `connect_error`:** handles token expiry — if token invalid, disconnects, refreshes, reconnects. Prevents hammering server.

**On `message:new`:** `store.receive(m)`, then either `notifyViewed` (if chat is open) or `message:delivered`.

**On `message:status`:** `store.setStatus(payload.id, payload.status)`.

**On `voice:new`:** `store.receiveVoice(payload)`, then `notifyViewed` or `message:delivered`.

**On `presence:update`:** `usePresence().set(user_id, online)`.

**On `typing`:** `useTyping().markTyping` / `clearTyping`.

**On `call:signal`:** relays via `callSignals` event bus to `useVoiceCall` handlers.

### `usePresence.ts` — Online users with grace period

Tracks which user ids are "online". Uses `useState<Set<string>>('online-users')`.

- `set(userId, online)` — online: adds to set, cancels any pending offline timer. Offline: schedules a 3-minute timer to remove the user (grace period).
- `isOnline(userId): boolean` — checks the set
- `clear()` — clears timers and set (on observer reconnect)

**Grace period (`OFFLINE_GRACE_MS = 180000`):** When a user goes offline, they stay in `onlineUsers` for 3 minutes. If they reconnect within that window, the timer is cancelled — the observer never sees them offline. This masks short-lived disconnects (refresh, network blip).

### `useTyping.ts` — Typing indicators

- `markTyping(kind, remoteId, fromUserId)` — adds user to typing list for that chat, resets the 5s expiry timer
- `clearTyping(kind, remoteId, fromUserId)` — removes user
- `isTyping(chatId): boolean` — any user typing in that chat
- `clearAll()` — clears all typing state

State: `Record<chatId, userId[]>` in `useState`. Timers stored in module-level `Map`.

### `useVoiceCall.ts` — Audio/video calls (PeerJS)

Handles the entire call lifecycle for both voice and video calls.

**PeerJS setup:** Uses `user.id` as the peer id (deterministic — no exchange needed). Fetches TURN credentials via `GET /api/turn-credentials`. Falls back to Google STUN if fetch fails.

**State:**

- `status: 'idle'|'calling'|'ringing'|'active'|'reconnecting'|'error'`
- `incoming: { peerId, connection, video } | null` — active incoming call
- `remotePeerId`, `muted`, `startedAt`, `lastAttemptedPeerId`
- `minimized` (boolean) — call overlay minimized to pill
- `isVideo`, `cameraOn`, `canSwitchCamera` — for video calls
- `currentMicId`, `currentSpeakerId` — persisted audio device preferences

**Methods:**

- `startCall(targetPeerId, video = false)` — initiates call. Requests mic (+camera if video). Creates `RTCPeerConnection`. Sets 30s timeout for no-answer.
- `answerCall()` — accepts incoming call. Requests media. Starts call.
- `rejectCall()` — rejects incoming call, emits `call:signal { type: 'reject' }`.
- `hangUp()` — ends call (any state). Emits `call:signal { type: 'cancel' }` (if ringing) or `'end'` (if active).
- `toggleMute()`, `toggleCamera()` — toggle local track enabled
- `callAgain()` — redials `lastAttemptedPeerId`
- `switchToVideo()` / `switchToAudio()` — mid-call mode switch. Emits `call:signal { type: 'switch-video' / 'switch-audio' }`.
- `switchCamera()` — cycles camera (mobile front/back). Uses `applyConstraints` first, then re-acquires via `getUserMedia`.
- `switchMic(deviceId)` — changes mic (preserves video track).
- `setSpeaker(deviceId)` — sets audio output device (Chrome/Edge only, via `setSinkId`).
- `minimize()` / `maximize()` — pill toggle
- `bindRemoteVideo(el)` — attaches remote video element
- `ensureRegistered()` — ensures PeerJS is connected (called at login)
- `destroy()` — cleans up on logout

**Call signals (`onCallSignal`)** handles `reject`, `cancel`, `end`, `switch-video`, `switch-audio` from the other party.

### `useRingtone.ts` — Call tones (Web Audio)

Synthesizes ringback (caller) and ringtone (callee) via `AudioContext` — no audio files needed.

- `startRingback()` — dual tone 440+480 Hz, 1.5s pulse every 5s (caller hears this while calling)
- `startRinging()` — dual tone 880+1320 Hz, two quick pulses every 3s (callee hears this while being called)
- `stop()` — stops the current tone

### `useVoiceNote.ts` — Voice note recording

Uses `MediaRecorder` with Opus (WebM), 24 kbps target bitrate.

- `start()` — starts recording with 24 kbps + 360s max duration
- `stop()` — returns `{ blob, durationMs }` after re-encoding if over 2 MB
- `cancel()` — aborts recording without producing a blob
- `consumeAutoStopped()` — returns the auto-stopped blob (when 360s limit hit)
- `recording`, `elapsedMs`, `error`, `autoStopped` — reactive state

**Size cap (2 MB):** if the raw blob exceeds 2 MB, `tryReencode()` uses WebCodecs `AudioEncoder` + `webm-muxer` to re-encode to Opus 24 kbps. If that fails, shows "Recording too large (max 2 MB)".

**Safari fallback:** Safari's MediaRecorder emits MP4/AAC (not WebM/Opus). The blob's actual MIME type is sent to the recipient, and the recipient's `VoiceNotePlayer` uses WebCodecs to decode WebM/Opus in Safari.

### `useAudioDevices.ts` — Device enumeration

- `inputs: Ref<MediaDeviceInfo[]>` — audio input (mic) devices
- `outputs: Ref<MediaDeviceInfo[]>` — audio output (speaker) devices
- `permissionGranted: Ref<boolean>` — whether device labels are visible (needs mic permission)
- `canSelectSpeaker: ComputedRef<boolean>` — `'setSinkId' in HTMLAudioElement.prototype` (Chrome/Edge desktop only)
- `refresh()`, `ensurePermission()` — enumerate devices (triggers permission prompt if needed)

### `useCountdown.ts` — Timer countdown

- `start(seconds)` — start counting down from `seconds`
- `active: ComputedRef<boolean>` — is counting down
- `label: ComputedRef<string>` — formatted `M:SS`
- `remaining: Ref<number>` — seconds left

Tracks end timestamp (not decrementing), so it stays accurate when tab is backgrounded.

### `useIsDesktop.ts` — Breakpoint detection

Returns a ref that's `true` when `window.matchMedia('(min-width: 1024px)')` matches. Browser-only; false on server.

### `useLastLogin.ts` — Login method memory

Remembers the last-used login method (OAuth provider or password) in `localStorage` under `last_login_method`, so the login form can show a "Last used" badge.

---

## Utilities

| File             | Functions                                                                                                                                                                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chat.ts`        | `formatChatTime(iso)` — "9:24 PM", "Yesterday", weekday, or "Dec 3". `formatDayLabel(iso)` — "Today" / "Yesterday" / "Dec 3" for message day dividers.                                                                                                                        |
| `errors.ts`      | `apiErrorMessage(e, fallback)` — extracts `{ error: string }` from `$fetch` error, or uses the fallback.                                                                                                                                                                      |
| `user.ts`        | `displayName(user)` — first+last name, or nickname, or username.                                                                                                                                                                                                              |
| `validators.ts`  | `validateUsername`, `validateName` (Unicode letters + combining marks), `validateEmail`, `validatePhone` (requires `+country` code, uses libphonenumber-js), `normalizePhone`, `passwordRules` (array of `{ key, label, test }` — length 8-128, upper, lower, digit, symbol). |
| `indexeddb.ts`   | IDB wrapper. `getDb(userId)`, `reqToPromise(req)`, `txPromise(tx)`. Row types: `ChatRow`, `MessageRow`, `MetaRow`. Store names: `chats`, `messages`, `meta`.                                                                                                                  |
| `voiceNoteDb.ts` | `putVoiceBlob(id, blob)`, `getVoiceBlob(id)`, `deleteVoiceBlob(id)`. Separate DB `kivo-voice-notes` with store `blobs`.                                                                                                                                                       |
| `callSignals.ts` | Event bus for call signaling. `onCallSignal(handler)`, `emitCallSignal(signal, fromPeerId)`. Used to relay `call:signal` from socket to `useVoiceCall`.                                                                                                                       |

---

## HTTP API Contract

All HTTP requests go through the **Nitro proxy** at `/api/*`. The `useApi()` composable handles auth (Bearer token + refresh on 401).

All error responses follow `{ "error": "message" }` — the frontend uses `apiErrorMessage()` to extract them.

### Auth

#### `POST /api/auth/login`

**Request:**

```json
{ "identifier": "email|phone|username", "password": "string", "client": "web" }
```

**Success (200):**

```json
{
  "access_token": "jwt-string",
  "token_type": "Bearer",
  "expires_in": 3600,
  "user": { "id": "uuid", "username": "...", "...": "..." }
}
```

Also sets a refresh cookie.

**Errors:** `401 { "error": "invalid credentials" }`, `400`, `429`.

#### `POST /api/auth/register`

**Request:**

```json
{
  "username": "string",
  "nickname": "string?",
  "first_name": "string?",
  "last_name": "string?",
  "email": "string?",
  "phone": "+243...",
  "date_of_birth": "YYYY-MM-DD?",
  "password": "string"
}
```

**Success (200/201):** Either an `AuthResponse` (same shape as login) or an empty response. Frontend auto-logins on empty response.

**Errors:** `400` (validation), `409` (username taken), etc.

#### `POST /api/auth/access-token`

**Request:** no body (uses refresh cookie).

**Success (200):** same shape as login response.

**Errors:** `401` (no/invalid cookie).

#### `POST /api/auth/logout`

**Request:** no body. Invalidates the refresh cookie on the backend.

**Success:** `204` / `200`.

### OAuth

- `GET /api/auth/google` — starts Google OAuth flow (redirects to Google)
- `GET /api/auth/apple` — starts Apple OAuth flow
- Backend redirects back to `/auth/callback` with one of: `?access_token=…`, cookie set, or `?code=…`
- `POST /api/auth/oauth/exchange` (optional) — `{ code }` → `AuthResponse`

### User

#### `GET /api/user/search/users?q=<text>`

**Request:** query `q` (search text).

**Success (200):**

```json
[
  {
    "id": "uuid",
    "username": "...",
    "nickname": "...",
    "first_name": "...",
    "last_name": "...",
    "image": "...",
    "phone": "..."
  }
]
```

(or `{ users: [...] }` — both shapes are handled)

**Errors:** `401`, `400`.

#### `GET /api/user/:id`

**Success (200):**

```json
{
  "id": "uuid",
  "username": "...",
  "nickname": "...",
  "first_name": "...",
  "last_name": "...",
  "image": "url|null",
  "bio": "string|null",
  "about": "string|null",
  "created_at": "ISO8601",
  "followers_count": 42,
  "following_count": 17,
  "is_following": false,
  "is_self": false
}
```

**Errors:** `404` (not found / deleted / banned), `400` (invalid UUID).

### Follow

#### `POST /api/follow/:user_id`

**Success (200):**

```json
{ "is_following": true, "followers_count": 43 }
```

Idempotent — following twice returns the same result.

**Errors:** `400 { "error": "cannot follow yourself" }`, `404`, `401`.

#### `DELETE /api/follow/:user_id`

**Success (200):**

```json
{ "is_following": false, "followers_count": 42 }
```

Idempotent.

#### `GET /api/user/:id/followers?cursor=&limit=`

**Success (200):**

```json
{
  "followers": [
    {
      "id": "uuid",
      "username": "...",
      "nickname": "...",
      "first_name": "...",
      "last_name": "...",
      "image": "url|null",
      "is_following": true
    }
  ],
  "next_cursor": "opaque-string"
}
```

`next_cursor` is **omitted** on the last page.

#### `GET /api/user/:id/following?cursor=&limit=`

Same shape but `{ "following": [...] }`.

Cursor is opaque; `next_cursor` is **omitted** when there are no more pages.

### Messages

#### `GET /api/messages?since=<ISO8601>`

Sync endpoint. `since` is optional (first sync has no `since`).

**Success (200):**

```json
{
  "messages": [
    {
      "id": "uuid",
      "kind": "direct|group",
      "chat": "uuid",
      "chat_name": "string",
      "chat_image": "url|null",
      "sender_id": "uuid",
      "body": "string",
      "image_url": "url|null",
      "created_at": "ISO8601"
    }
  ],
  "status_updates": [{ "id": "uuid", "status": "delivered|viewed|sent" }]
}
```

**Errors:** `401`, `400`.

### Groups (planned)

#### `POST /api/groups`

**Request:**

```json
{ "name": "string", "member_ids": ["uuid", "..."] }
```

**Success (200):**

```json
{ "id": "group-uuid", "name": "string", "image": "url|null" }
```

### OTP

#### `POST /api/otp/request`

**Request:** no body (uses authenticated user).

**Success (200):**

```json
{
  "message": "sent",
  "sent_to": "m***@e***.com",
  "expires_in": 300,
  "resend_after": 60
}
```

#### `POST /api/otp/verify`

**Request:** `{ "code": "123456" }`

**Success (200):** marks account as verified. Response shape unspecified (empty or `{ ok: true }`).

**Errors:** `400 { "error": "invalid or expired code" }`.

### TURN credentials

#### `GET /api/turn-credentials`

**Success (200):**

```json
{
  "iceServers": [
    {
      "urls": ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:443"]
    },
    {
      "urls": ["turn:turn.cloudflare.com:3478?transport=udp", "..."],
      "username": "short-lived-credential",
      "credential": "short-lived-secret"
    }
  ]
}
```

Backend calls Cloudflare Calls TURN API with the account's TURN key and returns the JSON verbatim.

---

## WebSocket Events

The client connects to `NUXT_PUBLIC_SOCKET_URL` using Socket.IO (`transports: ['websocket']`). Auth: `auth: cb => cb({ token: access_token.value })`.

### Client → Server

| Event                | Payload                                                                           | Purpose                                                                                                                                     |
| -------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `message:send`       | `{ id, kind, to, body }`                                                          | Send a text message. Server acks `{ ok: true, created_at }` or `{ ok: false, error }`. `to` is target user id (direct) or group id (group). |
| `message:delivered`  | `{ ids: string[] }`                                                               | Mark messages as delivered (recipient side)                                                                                                 |
| `message:viewed`     | `{ ids: string[] }`                                                               | Mark messages as viewed (recipient opened the chat)                                                                                         |
| `voice:send`         | `{ id, kind, to, mime, duration_ms, data }`                                       | Send a voice note. `data` is the blob (socket.io binary). Server acks `{ ok: true, delivered: boolean }` or `{ ok: false, error }`.         |
| `typing`             | `{ kind, to, state: 'start' \| 'stop' }`                                          | Typing indicator                                                                                                                            |
| `presence:subscribe` | `{ user_ids: string[] }`                                                          | Subscribe to presence updates for given users                                                                                               |
| `presence:offline`   | (no payload)                                                                      | Graceful offline signal (on tab unload)                                                                                                     |
| `call:signal`        | `{ to, type: 'cancel' \| 'reject' \| 'end' \| 'switch-video' \| 'switch-audio' }` | Call lifecycle signal relayed to the other party                                                                                            |

### Server → Client

| Event             | Payload                                          | Purpose                                           |
| ----------------- | ------------------------------------------------ | ------------------------------------------------- |
| `message:new`     | `IncomingMessage`                                | New text message                                  |
| `message:status`  | `{ id, status: 'delivered' \| 'viewed' }`        | Status update for a message we sent               |
| `voice:new`       | `IncomingVoice`                                  | New voice note (with `data: ArrayBuffer \| Blob`) |
| `typing`          | `{ kind, chat, from, state: 'start' \| 'stop' }` | Someone is typing in a chat                       |
| `presence:update` | `{ user_id, online: boolean }`                   | User came online/offline                          |
| `call:signal`     | `{ from, type }`                                 | Call lifecycle signal from the other party        |

### Server behavior (what the backend must do)

1. **Room = user id.** On socket connect, `socket.join(user_id)`. All emits to that room go to all of that user's active sockets.

2. **Text messages:** `message:send` → save to DB, broadcast `message:new` to recipient's room (`to` user id for direct, `group_id` for group). Ack the sender with `{ ok: true, created_at }`.

3. **Voice notes:** `voice:send` → do **not** persist. If recipient is online → emit `voice:new` to their room, ack `{ ok: true, delivered: true }`. If offline → queue in memory, ack `{ ok: true, delivered: false }`. On recipient's next connect, flush the queue via `voice:new`. Track `id → sender_id` in memory for delivery/viewed acks.

4. **Delivery/viewed acks:** `message:delivered` / `message:viewed` → look up sender of each `id` (DB for text; in-memory map for voice), emit `message:status` to sender's room.

5. **Presence:** maintain `user_id → subscriber_set`. `presence:subscribe` adds the caller to each listed user's subscribers. On socket connect (0→1 transitions) and disconnect (1→0), broadcast `presence:update` to subscribers. Also respond to `presence:subscribe` with current status for each listed user.

6. **Typing:** `typing { kind, to, state }` → emit `typing { kind, chat: sender_id, from: sender_id, state }` to `to`'s room. No storage.

7. **Call signals:** `call:signal { to, type }` → emit `call:signal { from: sender_id, type }` to `to`'s room.

---

## Data Storage (IndexedDB)

Per user, in database `kivo-<user_id>` (version 1).

### `chats` store (`keyPath: 'id'`)

```ts
interface ChatRow {
  id: string;
  kind: "direct" | "group";
  remote_id: string; // other user's id (direct) or group id
  name: string;
  image: string | null;
  last_message: string | null;
  last_message_at: string | null;
  last_message_sender_id: string | null;
  last_message_status: string | null;
  last_message_id: string | null;
  unread_count: number;
  created_at: string;
}
```

Index: `remote_id_kind` (composite unique) — prevents duplicate chats with the same remote.

### `messages` store (`keyPath: 'id'`)

```ts
interface MessageRow {
  id: string;
  chat_id: string;
  sender_id: string;
  body: string;
  image_url: string | null;
  audio_mime: string | null; // for voice notes
  audio_duration_ms: number | null;
  status: "sending" | "sent" | "delivered" | "viewed" | "received" | "failed";
  created_at: string;
}
```

Indexes: `chat_id`, `status`.

### `meta` store (`keyPath: 'key'`)

Key/value pairs. Currently used for `lastMessageSyncedAt` — the newest `created_at` from the last successful `/api/messages` sync.

### Voice note blobs

Separate database `kivo-voice-notes` (version 1), store `blobs` (`keyPath` not set — out-of-line keys by message id).

- `putVoiceBlob(id, blob)` — `blobs.put(blob, id)`
- `getVoiceBlob(id)` — `blobs.get(id)`
- `deleteVoiceBlob(id)` — `blobs.delete(id)`

These are **never sent to the server** — voice notes are ephemeral, relayed in real time and gone if the recipient was offline (except for the server's in-memory pending queue).

---

## Key Architecture Decisions

### 1. Local-first chat

Chats and messages live in IndexedDB. Sending is optimistic: `addOutgoing` writes a `'sending'` message immediately, then the ack updates it. On reconnect, `syncMessages` fills in gaps. This means:

- Fast UI (no waiting on server round trips)
- Works offline (queued sends flush on reconnect via `flushPending`)
- Chat list is always available (no loading spinner on every page)

### 2. Backend hidden behind a proxy

`server/api/[...].ts` forwards all `/api/*` requests to the backend with `x-proxy-secret` and `x-real-ip`. Benefits:

- **Secret never leaked to browser** — client can't see the Axum URL or the proxy secret
- **`x-real-ip` is trustworthy** — computed from the incoming `cf-connecting-ip` (Cloudflare) or socket IP (dev)
- **One origin** — the browser only knows `/api/*`. No CORS config needed.
- **Client IP spoofing prevented** — the proxy overrides `x-real-ip` and `x-proxy-secret` headers; any client-supplied values are discarded.

### 3. Socket.IO direct to backend (not through the proxy)

The Nitro proxy only does HTTP. WebSocket upgrades would require extra code to pass `101 Switching Protocols` through — not worth the complexity for now. Instead:

- **HTTP API calls**: browser → Nitro proxy → Axum
- **WebSocket**: browser → Axum directly (via `NUXT_PUBLIC_SOCKET_URL`)

Both paths end up at the same Axum server, but the socket path doesn't go through the Worker.

### 4. Ephemeral voice notes

Voice notes are **not stored on the server** — they're relayed once via Socket.IO. If the recipient is offline, the server queues them in memory and delivers on next connect. If the server restarts while a note is queued, the note is lost.

- **Sender stores the blob locally** so they can replay their own voice notes
- **Recipient stores the blob locally** when it arrives
- **Both can replay** from IndexedDB via `VoiceNotePlayer`

This is a deliberate trade-off: no server-side storage cost, at the expense of durability for offline recipients.

### 5. Presence with grace period

Presence is tracked client-side in `usePresence` as a `Set<userId>`. When a user goes offline (server broadcasts `presence:update { online: false }`), the observer doesn't immediately remove them — a 3-minute timer starts. If the user comes back (reconnect, `online: true`) within 3 minutes, the timer is cancelled. If not, the observer removes them at 3 min.

This masks:

- Page refreshes
- Brief network blips
- WiFi ↔ cellular handoffs

Without the grace period, every refresh would flicker the user "offline then online" for observers.

### 6. Optimistic status updates with monotonic guard

Message status flows `sending → sent → delivered → viewed`. `setStatus` has a **progression guard** — a `delivered` status update never overwrites a `viewed` one, even if it arrives later. Prevents flicker from out-of-order socket events or late acks.

### 7. E2EE roadmap

Encryption is designed but not yet implemented. Planned approach: non-extractable X25519 keypair per user in IndexedDB, public keys uploaded to `/api/keys`, ECIES encryption of message bodies (ephemeral keypair → ECDH → HKDF → AES-GCM), per-recipient envelopes.

Blocked on: key management backend (`/api/keys`), group chat support, and the decision to accept the multi-device trade-off (non-extractable keys don't sync).

### 8. Calls: PeerJS + Cloudflare TURN

Calls use PeerJS (WebRTC wrapper) for signaling + media. Peer IDs are the user's `id` (deterministic — no exchange needed). TURN credentials come from `GET /api/turn-credentials` (backend calls Cloudflare's API).

- **Audio calls:** `p.call(peerId, stream)` with no video track. PeerJS handles the rest.
- **Video calls:** `p.call(peerId, stream)` with video track + `metadata: { video: true }` so the recipient knows it's video before answering.
- **Mid-call switches:** `switchToVideo` / `switchToAudio` add/remove the video track via `addTrack` / `replaceTrack` and emit `call:signal { type: 'switch-video' / 'switch-audio' }`. PeerJS renegotiates automatically.
- **ICE restart:** if `iceConnectionState` goes `disconnected`, waits 10s then calls `restartIce()` (helps with WiFi↔cellular handoff). Fails after 25s total if still disconnected.

Call lifecycle signals (`cancel`, `reject`, `end`, `switch-*`) go through **Socket.IO `call:signal`** — not PeerJS's own close() method, which silently no-ops during ringing (PeerJS issue #1312). The signal is authoritative.

### 9. Voice note recording quality

`MediaRecorder` with Opus @ 24 kbps target. 360-second max duration (auto-stop → auto-send). 2 MB size cap. If the blob exceeds 2 MB (Safari AAC or if bitrate hint is ignored), WebCodecs re-encodes to Opus 24 kbps via `webm-muxer`. If re-encode fails, the send is refused with a "Recording too large" banner.

Playback: native `<audio>` element first (works for WebM/Opus on Chrome/Firefox, MP4/AAC on Safari). If native decode fails (e.g. Safari playing WebM/Opus from another user), falls back to WebCodecs + `mediabunny` demuxing + `AudioContext` playback.

### 10. Custom CSS utilities

`app/assets/css/main.css` defines Tailwind v4 utilities via `@utility`:

- `card`, `input`, `btn`, `btn-primary`, `btn-secondary`, `btn-danger` — general components
- `oauth`, `panel`, `pill-glass`, `pill-primary`, `field`, `badge` — auth page components

All colors come from the `--color-brand-*` scale. Default theme is teal/orange (depends on deployment). Text on `bg-brand-900` uses `text-brand-50` for high contrast.

---

## Common Development Tasks

### Add a new page

1. Create `app/pages/<path>.vue`
2. Add `definePageMeta({ middleware: 'auth' })` if it requires login
3. Add `useHead({ title: '...' })` for the browser tab
4. Use `<NuxtLink>` or `navigateTo()` to link to it

### Add a new chat feature

Most chat logic goes through `useChatStore`. Add methods there, then expose them via `useMessenger` if they involve socket events.

### Add a new backend endpoint

1. Verify the Axum backend has it deployed
2. Call it with `useApi()` from a composable — the proxy handles auth/refresh automatically
3. Update this README's API Contract section

### Debug a socket issue

Open DevTools → Network → WS → click the connected socket → **Messages** tab. Every socket.io frame is visible:

- `42["event", {...}]` — client→server event
- `42["event", {...}]` — server→client event
- `43[ack-id,{...}]` — ack response
- `2` / `3` — ping/pong

The `wrangler tail` command shows Worker logs (proxy requests, errors).

### Change the theme color

Edit `app/assets/css/main.css` → `@theme` block. The `--color-brand-900` through `--color-brand-50` scale is used everywhere. **Important:** the scale assumes 900 is darkest and 50 is lightest.

### Reset local data

DevTools → Application → IndexedDB → delete `kivo-<user_id>` and `kivo-voice-notes`. On next load, `syncMessages` refetches from the server (message history is preserved).

---

## Known Issues & Constraints

- **`profile/edit.vue`** is a placeholder. Profile editing isn't implemented.
- **Groups** are creatable but there's no group info/edit/leave UI yet.
- **Group calling** isn't supported (PeerJS mesh doesn't scale past ~4 participants).
- **Multi-device presence**: the same user logged in on two devices — both sockets join the same room. `presence:update` handling doesn't distinguish "user online on any device" vs "this device".
- **Voice notes** are ephemeral — offline recipients miss them if the server restarts.
- **E2EE** is designed but not implemented (blocked on backend key endpoints).
- **`/calls`, `/communities`, `/settings`, `/help`, `/profile/edit`** — nav links that don't have pages yet. Clicking them will 404.
- **Phone verification** — the OTP flow exists (`/verify`) but is disabled by default (see commented code in `middleware/auth.ts` — the `isVerified` check is commented out pending email/domain setup).

---

## Glossary

| Term                 | Meaning                                                                                 |
| -------------------- | --------------------------------------------------------------------------------------- |
| **Direct chat**      | 1-on-1 conversation between two users (`kind: 'direct'`)                                |
| **Group chat**       | Multi-user conversation (`kind: 'group'`)                                               |
| **Presence**         | Whether a user is currently online (with 3-min grace period on offline)                 |
| **Status**           | Message delivery state — `sending`, `sent`, `delivered`, `viewed`, `failed`, `received` |
| **Sync**             | `GET /api/messages?since=…` — fills in missed messages on reconnect                     |
| **Optimistic send**  | Write to local DB first, send to server second, update status from ack                  |
| **Grace period**     | 3-minute window before offline users are removed from the observer's presence set       |
| **Call signal**      | Socket.IO event (`call:signal`) for call lifecycle — separate from PeerJS's signaling   |
| **Peer id**          | The user's `id` — used as the PeerJS peer id (deterministic)                            |
| **TURN credentials** | Short-lived Cloudflare credentials for NAT traversal                                    |

---

## Support & Contributing

The backend (Axum) lives in a separate repository. Frontend questions should go to the developer who owns this repo. When the backend contract changes (new endpoint, changed payload, new socket event), **update the "HTTP API Contract" and "WebSocket Events" sections above** — this README is the source of truth for what the frontend expects from the backend.

**Key files to read first (for new devs):**

1. `app/composables/useAuth.ts` — how sessions work
2. `app/composables/useAPI.ts` — how authenticated requests work
3. `app/composables/useChatStore.ts` — the data model
4. `app/composables/useMessenger.ts` — socket connection and all listeners
5. `server/api/[...].ts` — the proxy
6. `app/pages/index.vue` — the main screen, orchestrates everything
