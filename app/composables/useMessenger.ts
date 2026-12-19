import { io, type Socket } from 'socket.io-client'
import type { Chat, IncomingMessage, Message } from '~/types/chat'
import { useChatStore } from './useChatStore';
import { useTyping } from './useTyping';

type SendAck = { ok: true; created_at: string } | { ok: false; error: string }
type Target = { kind: 'direct' | 'group'; remote_id: string }

// One connection for the whole app (browser only)
let socket: Socket | null = null

let unwatchPresence: (() => void) | undefined

export const useMessenger = () => {
  const { user, access_token, ensureSession, tokenValid } = useAuth()
  const store = useChatStore()
  const config = useRuntimeConfig()
  const connected = useState('socket-connected', () => false)

  function start() {
    if (socket) return
    const url = config.public.socketUrl as string ?? 'http://localhost:8080';
    if (!url) {
      console.warn('[socket] NUXT_PUBLIC_SOCKET_URL is not set')
      return
    }

    socket = io(url, {
      transports: ['websocket'],
      // Runs on every connection attempt, so a refreshed token is always used
      auth: (cb) => cb({ token: access_token.value }),
    })

    unwatchPresence = watch(
      () => store.directContactIds().sort().join('|'),
      (key) => {
        if (!socket?.connected) return
        if (!key) return
        socket.emit('presence:subscribe', { user_ids: key.split('|') })
      },
    )

    socket.on('connect', () => {
      connected.value = true
      void flushPending()
      void (async () => {
        try {
          await store.syncMessages()
          await flushDelivered()
          // After sync + delivered catch-up, if the user is sitting in a chat,
          // anything synced into it (or still pending from a reconnect) should be
          // marked viewed — otherwise they'd have to leave and re-enter for the
          // sender's dot to go green.
          const openId = store.getOpenChatId()
          if (openId) await notifyViewed(openId)
        } finally {
          subscribePresence()
        }
      })()
    })
    socket.on('disconnect', () => {
      connected.value = false
    })
    socket.on('presence:update', (payload: { user_id: string; online: boolean }) => {
      const chat = store.chats.value.find(
        (c) => c.kind === 'direct' && c.remote_id === payload.user_id,
      )
      if (chat) chat.online = payload.online
    })
    socket.on('message:new', async (m: IncomingMessage) => {
      const { chatId, wasOpen } = await store.receive(m)
      if (String(m.sender_id) === String(user.value?.id)) return
      if (!socket?.connected) return

      if (wasOpen) {
        // Recipient is looking at this chat right now — skip delivered and go
        // straight to viewed. notifyViewed finds the just-stored 'received' message
        // (status != 'viewed') and emits message:viewed to the sender.
        await notifyViewed(chatId)
      } else {
        socket.emit('message:delivered', { ids: [m.id] })
        await store.markDelivered([m.id])
      }
    })
    socket.on('message:status', (payload: { id: string; status: 'delivered' | 'viewed' }) => {
      if (payload?.status === 'delivered' || payload?.status === 'viewed') {
        void store.setStatus(payload.id, payload.status)
      }
    })

    const typing = useTyping()
    socket.on('typing', (payload: { kind: Chat['kind']; chat: string; from: string; state: 'start' | 'stop' }) => {
      if (payload.state === 'start') typing.markTyping(payload.kind, payload.chat, payload.from)
      else typing.clearTyping(payload.kind, payload.chat, payload.from)
    })

    // Guard against storms: several connect_error events can fire while we're
    // already mid-refresh.
    let handlingConnectError = false
    socket.on('connect_error', async () => {
      if (handlingConnectError) return
      handlingConnectError = true
      try {
        const s = socket
        if (!s) return

        if (!tokenValid()) {
          // Stale token: stop socket.io's auto-retry loop so it doesn't keep
          // hammering the server with an expired token. Refresh, then
          // reconnect — the auth callback picks up the fresh token.
          s.disconnect()
          if (await ensureSession()) s.connect()
          else stop()
          return
        }

        // Fresh token but the server rejected the handshake (socket.io's
        // `active` is false — that means "won't retry", i.e. a server-side
        // rejection, not a network error). Refresh anyway and reconnect once.
        if (!s.active) {
          if (await ensureSession()) s.connect()
          else stop()
        }
        // else: network trouble with a fresh token — socket.io keeps retrying.
      } finally {
        handlingConnectError = false
      }
    })
  }

  function stop() {
    socket?.disconnect()
    socket = null
    connected.value = false
    unwatchPresence?.()
    unwatchPresence = undefined
  }

  function subscribePresence() {
    if (!socket?.connected) return
    const ids = store.directContactIds()
    if (ids.length) socket.emit('presence:subscribe', { user_ids: ids })
  }

  function notifyOffline() {
    if (!socket?.connected) return
    socket.emit('presence:offline')
  }

  // Sends one message. If we're offline it stays "sending" and goes out on reconnect.
  function deliver(target: Target, message: { id: string; body: string }) {
    if (!socket?.connected) return
    socket.timeout(10_000).emit(
      'message:send',
      // E2EE: encrypt `body` here, before it leaves the browser
      { id: message.id, kind: target.kind, to: target.remote_id, body: message.body },
      (err: Error | null, res?: SendAck) => {
        if (err || !res?.ok) void store.setStatus(message.id, 'failed')
        else void store.setStatus(message.id, 'sent', res.created_at)
      },
    )
  }

  async function flushPending() {
    for (const m of await store.pendingOutgoing()) deliver(m, m)
  }

  async function send(chat: Chat, body: string) {
    const text = body.trim()
    if (!text) return
    const message = await store.addOutgoing(chat.id, text) // saved on this device first
    deliver(chat, message)
  }

  async function retry(message: Message) {
    const chat = store.chats.value.find((c) => c.id === message.chat_id)
    if (!chat) return
    await store.setStatus(message.id, 'sending')
    deliver(chat, message)
  }

  function sendTyping(chat: Chat) {
    if (!socket?.connected) return
    socket.emit('typing', { kind: chat.kind, to: chat.remote_id, state: 'start' })
  }

  function stopTyping(chat: Chat) {
    if (!socket?.connected) return
    socket.emit('typing', { kind: chat.kind, to: chat.remote_id, state: 'stop' })
  }

  async function flushDelivered() {
    if (!socket?.connected) return
    const ids = await store.pendingDeliveredIds()
    if (!ids.length) return
    socket.emit('message:delivered', { ids })
    await store.markDelivered(ids)
  }

  async function notifyViewed(chatId: string) {
    if (!socket?.connected) return
    const ids = await store.pendingViewedIds(chatId)
    if (!ids.length) return
    socket.emit('message:viewed', { ids })
    await store.markViewed(ids)
  }

  return { 
    connected, 
    start, stop, send, retry, notifyViewed, sendTyping, stopTyping, notifyOffline, subscribePresence 
  }
}