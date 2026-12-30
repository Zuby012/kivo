import { useKeys } from '~/composables/useKeys'
import type { Chat, IncomingMessage, Message } from '~/types/chat'
import { isEncrypted, encryptMessage, type Recipient } from '~/utils/crypto'
import {
  getDb, reqToPromise, txPromise,
  STORE_CHATS, STORE_MESSAGES, STORE_META,
  type ChatRow, type MessageRow, type MetaRow,
} from '~/utils/indexeddb'

type Status = 'idle' | 'loading' | 'ready' | 'error'

interface IncomingVoice {
  id: string
  kind: 'direct' | 'group'
  chat: string
  chat_name: string
  chat_image: string | null
  sender_id: string
  mime: string
  duration_ms: number
  data: ArrayBuffer | Blob
  created_at: string
}

export const useChatStore = () => {
  const { user } = useAuth()
  const api = useApi()

  const chats = useState<Chat[]>('chats', () => [])
  const status = useState<Status>('chats-status', () => 'idle')
  const openChatId = useState<string | null>('open-chat-id', () => null)
  const messages = useState<Message[]>('open-chat-messages', () => [])
  const messagesStatus = useState<Status>('open-chat-messages-status', () => 'idle')

  function database(): Promise<IDBDatabase> {
    if (!user.value) throw new Error('Not signed in')
    return getDb(user.value.id)
  }

  function toChat(row: ChatRow): Chat {
    return {
      id: row.id,
      remote_id: row.remote_id,
      name: row.name,
      image: row.image,
      kind: row.kind,
      last_message: row.last_message,
      last_message_at: row.last_message_at,
      unread_count: row.unread_count,
      last_message_sender_id: row.last_message_sender_id,
      last_message_status: row.last_message_status as Message['status'] | null,
    }
  }

  function toMessage(row: MessageRow): Message {
    return {
      id: row.id,
      chat_id: row.chat_id,
      sender_id: row.sender_id,
      body: row.body,
      image_url: row.image_url,
      audio_mime: row.audio_mime,
      audio_duration_ms: row.audio_duration_ms,
      status: row.status as Message['status'],
      created_at: row.created_at,
    }
  }

  async function encryptForChat(chat: Chat, plaintext: string): Promise<string> {
    if (!user.value) throw new Error('Not signed in')

    // Group E2EE isn't implemented yet — send plaintext so groups keep working
    if (chat.kind === 'group') {
      console.warn('[e2ee] group chats are not yet E2EE — sending plaintext')
      return plaintext
    }

    const keys = useKeys()
    const myId = String(user.value.id)
    const [myDevices, peerDevices] = await Promise.all([
      keys.getPeerDevices(myId),
      keys.getPeerDevices(String(chat.remote_id)),
    ])

    if (peerDevices.length === 0) {
      throw new Error('Recipient has not set up E2EE yet — they need to log in once.')
    }

    // Encrypt for peer devices + own devices (so the sender can decrypt their
    // own sent message on all their devices)
    const recipients: Recipient[] = [
      ...myDevices.map((d) => ({ deviceId: d.device_id, publicKey: d.public_key })),
      ...peerDevices.map((d) => ({ deviceId: d.device_id, publicKey: d.public_key })),
    ]

    // Dedupe by device_id
    const seen = new Set<string>()
    const unique = recipients.filter((r) => {
      if (seen.has(r.deviceId)) return false
      seen.add(r.deviceId)
      return true
    })

    const payload = await encryptMessage(plaintext, unique)
    return JSON.stringify(payload)
  }

  // ---------- reading ----------

  async function refreshChats() {
    const db = await database()
    const tx = db.transaction(STORE_CHATS, 'readonly')
    const store = tx.objectStore(STORE_CHATS)
    const rows = (await reqToPromise(store.getAll())) as ChatRow[]
    rows.sort((a, b) => {
      const at = a.last_message_at ?? a.created_at
      const bt = b.last_message_at ?? b.created_at
      return bt.localeCompare(at)
    })

    // Decrypt last_message previews. Ciphertext → plaintext; plaintext passes
    // through unchanged; corrupt ciphertext → "[Encrypted]" placeholder.
    const keys = useKeys()
    for (const r of rows) {
      if (r.last_message && isEncrypted(r.last_message)) {
        try {
          r.last_message = await keys.decryptBody(r.last_message)
        } catch {
          r.last_message = '[Encrypted]'
        }
      }
    }

    chats.value = rows.map(toChat)
  }

  async function load() {
    status.value = 'loading'
    try {
      await refreshChats()
      status.value = 'ready'
    } catch (e) {
      console.error('[chats] could not read the local database', e)
      status.value = 'error'
    }
  }

  async function refreshMessages() {
    const id = openChatId.value
    if (!id) return
    const db = await database()
    const tx = db.transaction(STORE_MESSAGES, 'readonly')
    const store = tx.objectStore(STORE_MESSAGES)
    const idx = store.index('chat_id')
    const rows = (await reqToPromise(idx.getAll(id))) as MessageRow[]
    rows.sort((a, b) => a.created_at.localeCompare(b.created_at))

    // Decrypt each body for display.
    const keys = useKeys()
    const decrypted: MessageRow[] = await Promise.all(
      rows.map(async (r) => {
        let body = r.body
        try {
          body = await keys.decryptBody(r.body)
        } catch (e) {
          console.warn('[chats] could not decrypt message', r.id, e)
          body = '[Encrypted — cannot decrypt]'
        }
        return { ...r, body }
      }),
    )

    if (openChatId.value === id) messages.value = decrypted.map(toMessage)
  }

  async function getLastMessageSyncedAt(): Promise<string | null> {
    const db = await database()
    const tx = db.transaction(STORE_META, 'readonly')
    const store = tx.objectStore(STORE_META)
    const row = (await reqToPromise(store.get('lastMessageSyncedAt'))) as MetaRow | undefined
    return row?.value ?? null
  }

  async function setLastMessageSyncedAt(value: string) {
    const db = await database()
    const tx = db.transaction(STORE_META, 'readwrite')
    const txDone = txPromise(tx)
    const store = tx.objectStore(STORE_META)
    store.put({ key: 'lastMessageSyncedAt', value })
    await txDone
  }

  async function markRead(id: string) {
    const db = await database()
    const tx = db.transaction(STORE_CHATS, 'readwrite')
    const txDone = txPromise(tx)
    const store = tx.objectStore(STORE_CHATS)
    const chat = (await reqToPromise(store.get(id))) as ChatRow | undefined
    if (chat && chat.unread_count > 0) {
      chat.unread_count = 0
      store.put(chat)
    }
    await txDone
    await refreshChats()
  }

  async function openChat(id: string | null) {
    openChatId.value = id
    messages.value = []
    if (!id) {
      messagesStatus.value = 'idle'
      return
    }
    messagesStatus.value = 'loading'
    try {
      await refreshMessages()
      messagesStatus.value = 'ready'
      await markRead(id)
    } catch (e) {
      console.error('[chats] could not read messages', e)
      messagesStatus.value = 'error'
    }
  }

  // ---------- writing ----------

  async function findOrCreateChat(
    kind: 'direct' | 'group',
    remoteId: string,
    name: string,
    image: string | null,
  ): Promise<string> {
    const db = await database()
    const tx = db.transaction(STORE_CHATS, 'readwrite')
    const txDone = txPromise(tx)
    const store = tx.objectStore(STORE_CHATS)
    const idx = store.index('remote_id_kind')

    const existing = (await reqToPromise(idx.get([remoteId, kind]))) as ChatRow | undefined
    if (existing) {
      await txDone
      return existing.id
    }

    const chat: ChatRow = {
      id: crypto.randomUUID(),
      kind,
      remote_id: remoteId,
      name,
      image,
      last_message: null,
      last_message_at: null,
      last_message_sender_id: null,
      last_message_status: null,
      last_message_id: null,
      unread_count: 0,
      created_at: new Date().toISOString(),
    }
    store.put(chat)
    await txDone
    return chat.id
  }

  async function createDirectChat(person: { remote_id: string; name: string; image: string | null }) {
    const id = await findOrCreateChat('direct', person.remote_id, person.name, person.image)
    await refreshChats()
    return id
  }

  async function saveMessage(
    chatId: string,
    m: Message,
    unreadIncrement: number,
    opts: { refresh?: boolean; preview?: string } = {},
  ): Promise<boolean> {
    const db = await database()
    const tx = db.transaction([STORE_MESSAGES, STORE_CHATS], 'readwrite')
    const txDone = txPromise(tx)
    const msgStore = tx.objectStore(STORE_MESSAGES)
    const chatStore = tx.objectStore(STORE_CHATS)

    const existing = await reqToPromise(msgStore.get(m.id))
    if (existing) {
      await txDone
      return false
    }

    const row: MessageRow = {
      id: m.id,
      chat_id: chatId,
      sender_id: m.sender_id,
      body: m.body,
      image_url: m.image_url ?? null,
      audio_mime: m.audio_mime ?? null,
      audio_duration_ms: m.audio_duration_ms ?? null,
      status: m.status,
      created_at: m.created_at,
    }
    msgStore.put(row)

    const chat = (await reqToPromise(chatStore.get(chatId))) as ChatRow | undefined
    if (chat) {
      const isNewer = !chat.last_message_at || chat.last_message_at < m.created_at
      if (isNewer) {
        // Prefer the caller's plaintext preview when given (outgoing messages,
        // and incoming messages after decrypt). Otherwise fall back to m.body
        // — but refreshChats will decrypt that if it's ciphertext.
        chat.last_message = opts.preview ?? (m.body || (m.audio_mime ? '🎤 Voice message' : 'Photo'))
        chat.last_message_at = m.created_at
        chat.last_message_sender_id = m.sender_id
        chat.last_message_status = m.status
        chat.last_message_id = m.id
      }
      chat.unread_count = (chat.unread_count || 0) + unreadIncrement
      chatStore.put(chat)
    }

    await txDone

    if (opts.refresh !== false) {
      await refreshChats()
      if (openChatId.value === chatId) await refreshMessages()
    }
    return true
  }

  async function addOutgoing(chatId: string, plaintext: string): Promise<Message> {
    if (!user.value) throw new Error('Not signed in')
    const chat = chats.value.find((c) => c.id === chatId)
    if (!chat) throw new Error('Chat not found')

    const body = await encryptForChat(chat, plaintext)

    const message: Message = {
      id: crypto.randomUUID(),
      chat_id: chatId,
      sender_id: user.value.id,
      body,                       // ciphertext
      image_url: null,
      audio_mime: null,
      audio_duration_ms: null,
      status: 'sending',
      created_at: new Date().toISOString(),
    }
    await saveMessage(chatId, message, 0, { preview: plaintext })
    return message
  }
  async function addOutgoingVoice(
    chatId: string,
    blob: Blob,
    mime: string,
    durationMs: number,
  ): Promise<Message> {
    if (!user.value) throw new Error('Not signed in')
    const message: Message = {
      id: crypto.randomUUID(),
      chat_id: chatId,
      sender_id: user.value.id,
      body: '',
      image_url: null,
      audio_mime: mime,
      audio_duration_ms: durationMs,
      status: 'sending',
      created_at: new Date().toISOString(),
    }
    const { putVoiceBlob } = await import('~/utils/voiceNoteDb')
    await putVoiceBlob(message.id, blob)
    // Voice note blobs are NOT encrypted yet — see §8 of the design doc.
    // The preview is a plaintext placeholder string, not ciphertext.
    await saveMessage(chatId, message, 0, { preview: '🎤 Voice message' })
    return message
  }

  async function receive(
    m: IncomingMessage,
    opts: { refresh?: boolean } = {},
  ): Promise<{ chatId: string; wasOpen: boolean }> {
    const chatId = await findOrCreateChat(m.kind, m.chat, m.chat_name, m.chat_image)
    const isMine = !!user.value && String(m.sender_id) === String(user.value.id)
    const wasOpen = openChatId.value === chatId
    const unreadDelta = isMine || wasOpen ? 0 : 1

    // Decrypt for the chat list preview. If this device has no envelope
    // (message sent before this device existed), leave the preview empty.
    let preview = ''
    try {
      preview = await useKeys().decryptBody(m.body)
    } catch {
      preview = ''
    }

    await saveMessage(chatId, {
      id: m.id,
      chat_id: chatId,
      sender_id: m.sender_id,
      body: m.body,               // store ciphertext
      image_url: m.image_url ?? null,
      audio_mime: null,
      audio_duration_ms: null,
      status: isMine ? 'sent' : 'received',
      created_at: m.created_at,
    }, unreadDelta, { ...opts, preview })

    return { chatId, wasOpen }
  }

  async function receiveVoice(
    m: IncomingVoice,
    opts: { refresh?: boolean } = {},
  ): Promise<{ chatId: string; wasOpen: boolean }> {
    const chatId = await findOrCreateChat(m.kind, m.chat, m.chat_name, m.chat_image)
    const isMine = !!user.value && String(m.sender_id) === String(user.value.id)
    const wasOpen = openChatId.value === chatId
    const unreadDelta = isMine || wasOpen ? 0 : 1

    const blob = m.data instanceof Blob ? m.data : new Blob([m.data], { type: m.mime })
    const { putVoiceBlob } = await import('~/utils/voiceNoteDb')
    await putVoiceBlob(m.id, blob)

    await saveMessage(chatId, {
      id: m.id,
      chat_id: chatId,
      sender_id: m.sender_id,
      body: '',
      image_url: null,
      audio_mime: m.mime,
      audio_duration_ms: m.duration_ms,
      status: isMine ? 'sent' : 'received',
      created_at: m.created_at,
    }, unreadDelta, { ...opts, preview: '🎤 Voice message' })

    return { chatId, wasOpen }
  }

  function getOpenChatId(): string | null {
    return openChatId.value
  }

  async function setStatus(
    id: string,
    newStatus: Message['status'],
    createdAt?: string,
    opts: { refresh?: boolean } = {},
  ) {
    const db = await database()
    const tx = db.transaction([STORE_MESSAGES, STORE_CHATS], 'readwrite')
    const txDone = txPromise(tx)
    const msgStore = tx.objectStore(STORE_MESSAGES)
    const chatStore = tx.objectStore(STORE_CHATS)

    const msg = (await reqToPromise(msgStore.get(id))) as MessageRow | undefined
    if (!msg) {
      await txDone
      return
    }

    const progression: Record<string, number> = { sent: 1, delivered: 2, viewed: 3 }
    const newRank = progression[newStatus] ?? 0
    if (newRank > 0) {
      const currentRank = progression[msg.status] ?? 0
      if (newRank < currentRank) {
        await txDone
        return
      }
    }

    msg.status = newStatus
    if (createdAt) msg.created_at = createdAt
    msgStore.put(msg)

    const chat = (await reqToPromise(chatStore.get(msg.chat_id))) as ChatRow | undefined
    if (chat && chat.last_message_id === id) {
      chat.last_message_status = newStatus
      chatStore.put(chat)
    }

    await txDone

    if (opts.refresh !== false) {
      await refreshChats()
      await refreshMessages()
    }
  }

  // ---------- sync ----------

  const syncInFlight = new Map<string, Promise<void>>()

  interface SyncStatusUpdate {
    id: string
    status: Message['status']
  }

  function parseSyncResponse(res: unknown): {
    messages: IncomingMessage[]
    statusUpdates: SyncStatusUpdate[]
  } {
    if (Array.isArray(res)) {
      return { messages: res as IncomingMessage[], statusUpdates: [] }
    }
    if (res && typeof res === 'object') {
      const r = res as Record<string, unknown>
      return {
        messages: Array.isArray(r.messages) ? (r.messages as IncomingMessage[]) : [],
        statusUpdates: Array.isArray(r.status_updates) ? (r.status_updates as SyncStatusUpdate[]) : [],
      }
    }
    console.warn('[sync] unexpected /api/messages response:', res)
    return { messages: [], statusUpdates: [] }
  }

  const VALID_STATUS_UPDATES = new Set<Message['status']>(['sent', 'delivered', 'viewed'])

  async function doSyncMessages() {
    if (!user.value) return
    const since = await getLastMessageSyncedAt()
    const res = await api<unknown>('/api/messages', { query: since ? { since } : {} })

    const { messages: incoming, statusUpdates } = parseSyncResponse(res)
    if (!incoming.length && !statusUpdates.length) return

    const sorted = [...incoming].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    )

    for (const m of sorted) {
      await receive(m, { refresh: false })
    }

    for (const su of statusUpdates) {
      if (!VALID_STATUS_UPDATES.has(su.status)) continue
      await setStatus(su.id, su.status, undefined, { refresh: false })
    }

    if (sorted.length) await refreshChats()
    if (openChatId.value) await refreshMessages()

    if (sorted.length) {
      const last = sorted[sorted.length - 1]!.created_at
      await setLastMessageSyncedAt(last)
    }
  }

  function syncMessages(): Promise<void> {
    if (!user.value) return Promise.resolve()
    const key = String(user.value.id)
    const existing = syncInFlight.get(key)
    if (existing) return existing

    const promise = doSyncMessages()
      .catch((e) => { console.error('[sync] /api/messages failed', e) })
      .finally(() => { syncInFlight.delete(key) })
    syncInFlight.set(key, promise)
    return promise
  }

  function directContactIds(): string[] {
    const ids = new Set<string>()
    for (const c of chats.value) {
      if (c.kind === 'direct') ids.add(c.remote_id)
    }
    return [...ids]
  }

  async function pendingOutgoing() {
    const db = await database()
    const tx = db.transaction([STORE_MESSAGES, STORE_CHATS], 'readonly')
    const msgStore = tx.objectStore(STORE_MESSAGES)
    const chatStore = tx.objectStore(STORE_CHATS)

    const statusIdx = msgStore.index('status')
    const sending = (await reqToPromise(statusIdx.getAll('sending'))) as MessageRow[]
    const results: {
      id: string
      body: string
      audio_mime: string | null
      audio_duration_ms: number | null
      kind: 'direct' | 'group'
      remote_id: string
      created_at: string
    }[] = []

    for (const m of sending) {
      const chat = (await reqToPromise(chatStore.get(m.chat_id))) as ChatRow | undefined
      if (chat) {
        results.push({
          id: m.id,
          body: m.body,
          audio_mime: m.audio_mime,
          audio_duration_ms: m.audio_duration_ms,
          kind: chat.kind,
          remote_id: chat.remote_id,
          created_at: m.created_at,
        })
      }
    }

    results.sort((a, b) => a.created_at.localeCompare(b.created_at))
    return results
  }

  async function pendingDeliveredIds(): Promise<string[]> {
    if (!user.value) return []
    const db = await database()
    const tx = db.transaction(STORE_MESSAGES, 'readonly')
    const store = tx.objectStore(STORE_MESSAGES)
    const idx = store.index('status')
    const received = (await reqToPromise(idx.getAll('received'))) as MessageRow[]
    return received.filter((m) => m.sender_id !== user.value!.id).map((m) => m.id)
  }

  async function markDelivered(ids: string[]) {
    if (!ids.length) return
    const db = await database()
    const tx = db.transaction(STORE_MESSAGES, 'readwrite')
    const txDone = txPromise(tx)
    const store = tx.objectStore(STORE_MESSAGES)

    for (const id of ids) {
      const msg = (await reqToPromise(store.get(id))) as MessageRow | undefined
      if (msg) {
        msg.status = 'delivered'
        store.put(msg)
      }
    }
    await txDone
    if (openChatId.value) await refreshMessages()
  }

  async function pendingViewedIds(chatId: string): Promise<string[]> {
    if (!user.value) return []
    const db = await database()
    const tx = db.transaction(STORE_MESSAGES, 'readonly')
    const store = tx.objectStore(STORE_MESSAGES)
    const idx = store.index('chat_id')
    const all = (await reqToPromise(idx.getAll(chatId))) as MessageRow[]
    return all.filter((m) => m.sender_id !== user.value!.id && m.status !== 'viewed').map((m) => m.id)
  }

  async function markViewed(ids: string[]) {
    if (!ids.length) return
    const db = await database()
    const tx = db.transaction(STORE_MESSAGES, 'readwrite')
    const txDone = txPromise(tx)
    const store = tx.objectStore(STORE_MESSAGES)

    for (const id of ids) {
      const msg = (await reqToPromise(store.get(id))) as MessageRow | undefined
      if (msg) {
        msg.status = 'viewed'
        store.put(msg)
      }
    }
    await txDone
    if (openChatId.value) await refreshMessages()
  }

  function reset() {
    chats.value = []
    status.value = 'idle'
    openChatId.value = null
    messages.value = []
    messagesStatus.value = 'idle'
  }

  return {
    chats, status, messages, messagesStatus,
    load, openChat, createDirectChat, receive, receiveVoice, getOpenChatId,
    addOutgoing, addOutgoingVoice, setStatus, pendingOutgoing, reset,
    syncMessages,
    pendingDeliveredIds, markDelivered, pendingViewedIds, markViewed, directContactIds,
  }
}