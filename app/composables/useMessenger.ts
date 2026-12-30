import { io, type Socket } from 'socket.io-client'
import type { Chat, IncomingMessage, Message } from '~/types/chat'
import { useKeys } from '~/composables/useKeys'
import { useChatStore } from './useChatStore';
import { useTyping } from './useTyping';
import { usePresence } from './usePresence';
import { emitCallSignal } from '~/utils/callSignals'
import { getVoiceBlob } from '~/utils/voiceNoteDb'
import { wipeRevokedDevice } from '~/utils/revocation'

type SendAck = { ok: true; created_at: string } | { ok: false; error: string }
type Target = { kind: 'direct' | 'group'; remote_id: string }

// One connection for the whole app (browser only)
let socket: Socket | null = null

let unwatchPresence: (() => void) | undefined

export const getSocket = () => socket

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

    const keys = useKeys()
    socket = io(url, {
      transports: ['websocket'],
      auth: (cb) => cb({
        token: access_token.value,
        device_id: keys.myDeviceId.value,
      }),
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
      usePresence().clear()
      void flushPending()
      void (async () => {
        try {
          await store.syncMessages()
          await flushDelivered()
          const openId = store.getOpenChatId()
          if (openId) await notifyViewed(openId)
        } catch (e) {
          console.error('[messenger] post-connect catch-up failed', e)
        } finally {
          subscribePresence()
        }
      })()
    })
    socket.on('disconnect', () => {
      connected.value = false
    })
    socket.on('presence:update', (payload: { user_id: string; online: boolean }) => {
      usePresence().set(payload.user_id, payload.online)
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

    socket.on('voice:new', async (payload: IncomingVoice) => {
      const { chatId, wasOpen } = await store.receiveVoice(payload)
      if (String(payload.sender_id) === String(user.value?.id)) return
      if (!socket?.connected) return

      if (wasOpen) {
        await notifyViewed(chatId)
      } else {
        socket.emit('message:delivered', { ids: [payload.id] })
        await store.markDelivered([payload.id])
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

    socket.on('call:signal', (p: { from: string; type: 'cancel' | 'reject' | 'end' }) => {
      if (p?.type) emitCallSignal(p.type, p.from)
    })

    socket.on('device:revoked', (payload: { device_id: string }) => {
      const mine = useKeys().myDeviceId.value
      if (mine && payload?.device_id === mine) {
        void wipeRevokedDevice()
      }
      // Else: another device of mine was revoked — ignore (device list page will
      // refresh if open)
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
          s.disconnect()
          if ((await ensureSession()) && tokenValid()) s.connect()
          else stop()
          return
        }

        if (!s.active) {
          if ((await ensureSession()) && tokenValid()) s.connect()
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
    usePresence().clear()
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
    for (const m of await store.pendingOutgoing()) {
      if (m.audio_mime) {
        const blob = await getVoiceBlob(m.id)
        if (!blob) continue
        const chat = store.chats.value.find((c) => c.kind === m.kind && c.remote_id === m.remote_id)
        if (!chat) continue
        const message = {
          id: m.id,
          chat_id: chat.id,
          sender_id: user.value?.id ?? '',
          body: '',
          audio_mime: m.audio_mime,
          audio_duration_ms: m.audio_duration_ms ?? 0,
          status: 'sending' as const,
          created_at: '',
        }
        deliverVoice(chat, message, blob)
      } else {
        deliver(m, m)
      }
    }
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

  async function sendVoice(chat: Chat, blob: Blob, durationMs: number) {
    const mime = blob.type || 'audio/webm'
    const message = await store.addOutgoingVoice(chat.id, blob, mime, durationMs)
    deliverVoice(chat, message, blob)
  }

  function deliverVoice(chat: Chat, message: Message, blob: Blob) {
    if (!socket?.connected) return
    socket.timeout(30_000).emit(
      'voice:send',
      {
        id: message.id,
        to: chat.remote_id,
        kind: chat.kind,
        mime: message.audio_mime,
        duration_ms: message.audio_duration_ms,
        data: blob,
      },
      (err: Error | null, res?: { ok: true; delivered: boolean } | { ok: false; error: string }) => {
        if (err || !res?.ok) void store.setStatus(message.id, 'failed')
        else if (res.delivered) void store.setStatus(message.id, 'delivered')
        else void store.setStatus(message.id, 'sent')
      },
    )
  }

  return { 
    connected, 
    start, stop, send, retry, notifyViewed, sendTyping, stopTyping, notifyOffline, subscribePresence, sendVoice
  }
}