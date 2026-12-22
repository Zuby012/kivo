import type { Chat, IncomingMessage, Message } from '~/types/chat'
import { putVoiceBlob, getVoiceBlob } from '~/utils/voiceNoteDb'
import { getDb } from '~/utils/localdb'

type Status = 'idle' | 'loading' | 'ready' | 'error'

export const useChatStore = () => {
  const { user } = useAuth()
  const api = useApi()
  const chats = useState<Chat[]>('chats', () => [])
  const status = useState<Status>('chats-status', () => 'idle')
  const openChatId = useState<string | null>('open-chat-id', () => null)
  const messages = useState<Message[]>('open-chat-messages', () => [])
  const messagesStatus = useState<Status>('open-chat-messages-status', () => 'idle')

  function database() {
    if (!user.value) throw new Error('Not signed in')
    return getDb(user.value.id)
  }

  // ---------- reading ----------
  async function refreshChats() {
  const { sql } = await database()
  chats.value = (await sql`
    SELECT c.id, c.kind, c.remote_id, c.name, c.image, c.last_message, c.last_message_at, c.unread_count,
           m.sender_id AS last_message_sender_id,
           m.status    AS last_message_status
    FROM chats c
    LEFT JOIN messages m ON m.id = (
      SELECT id FROM messages WHERE chat_id = c.id ORDER BY created_at DESC LIMIT 1
    )
    ORDER BY COALESCE(c.last_message_at, c.created_at) DESC
  `) as Chat[]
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
    const { sql } = await database()
    const rows = (await sql`
      SELECT id, chat_id, sender_id, body, image_url, audio_mime, audio_duration_ms, status, created_at
      FROM messages
      WHERE chat_id = ${id}
      ORDER BY created_at ASC
    `) as Message[]
    if (openChatId.value === id) messages.value = rows
  }

  async function getLastMessageSyncedAt(): Promise<string | null> {
    const { sql } = await database()
    const rows = await sql`SELECT value FROM meta WHERE key = 'lastMessageSyncedAt'`
    return (rows[0]?.value as string) ?? null
  }

  async function setLastMessageSyncedAt(value: string) {
    const { sql } = await database()
    await sql`
      INSERT INTO meta (key, value) VALUES ('lastMessageSyncedAt', ${value})
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `
  }

  async function markRead(id: string) {
    const { sql } = await database()
    await sql`UPDATE chats SET unread_count = 0 WHERE id = ${id}`
    await refreshChats()
  }

  // The chat currently on screen, or null. Its messages are loaded and it counts as read.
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
    const { sql } = await database()
    await sql`
      INSERT OR IGNORE INTO chats (id, kind, remote_id, name, image, created_at)
      VALUES (${crypto.randomUUID()}, ${kind}, ${remoteId}, ${name}, ${image}, ${new Date().toISOString()})
    `
    const [row] = await sql`SELECT id FROM chats WHERE kind = ${kind} AND remote_id = ${remoteId}`
    if (!row) throw new Error('Could not create the chat')
    return row.id as string
  }

  // For the "new chat" screen: start a conversation with a user
  async function createDirectChat(person: { remote_id: string; name: string; image: string | null }) {
    const id = await findOrCreateChat('direct', person.remote_id, person.name, person.image)
    await refreshChats()
    return id
  }

  // Saves a message and updates the chat preview. Returns false if it was already stored.
  async function saveMessage(
    chatId: string,
    m: Message,
    unreadIncrement: number,
    opts: { refresh?: boolean } = {},
  ) {
    const { sql } = await database()

    // INSERT OR IGNORE + RETURNING: rows.length > 0 means we actually inserted.
    // This makes dedup atomic — no SELECT-then-INSERT race with socket deliveries.
    const inserted = await sql`
      INSERT OR IGNORE INTO messages (id, chat_id, sender_id, body, image_url, audio_mime, audio_duration_ms, status, created_at)
      VALUES (${m.id}, ${chatId}, ${m.sender_id}, ${m.body}, ${m.image_url ?? null}, ${m.audio_mime ?? null}, ${m.audio_duration_ms ?? null}, ${m.status}, ${m.created_at})
      RETURNING id
    `
    if (!inserted.length) return false // duplicate; do not touch the chat row

    // Preview only moves forward: a sync delivering an older message must not
    // overwrite a newer preview that a socket delivery already wrote.
    await sql`
      UPDATE chats
      SET last_message = CASE WHEN COALESCE(last_message_at, '') < ${m.created_at}
            THEN ${m.body || (m.audio_mime ? '🎤 Voice message' : 'Photo')}
            ELSE last_message END,
          last_message_at = CASE WHEN COALESCE(last_message_at, '') < ${m.created_at} THEN ${m.created_at} ELSE last_message_at END,
          unread_count = unread_count + ${unreadIncrement}
      WHERE id = ${chatId}
    `

    if (opts.refresh !== false) {
      await refreshChats()
      if (openChatId.value === chatId) await refreshMessages()
    }
    return true
  }

  async function addOutgoing(chatId: string, body: string): Promise<Message> {
    if (!user.value) throw new Error('Not signed in')
    const message: Message = {
      id: crypto.randomUUID(),
      chat_id: chatId,
      sender_id: user.value.id,
      body,
      image_url: null,
      status: 'sending',
      created_at: new Date().toISOString(),
    }
    await saveMessage(chatId, message, 0)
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
    await putVoiceBlob(message.id, blob)
    await saveMessage(chatId, message, 0)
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

    await saveMessage(
      chatId,
      {
        id: m.id,
        chat_id: chatId,
        sender_id: m.sender_id,
        body: m.body,
        image_url: m.image_url ?? null,
        status: isMine ? 'sent' : 'received',
        created_at: m.created_at,
      },
      unreadDelta,
      opts,
    )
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
    await putVoiceBlob(m.id, blob)

    await saveMessage(
      chatId,
      {
        id: m.id,
        chat_id: chatId,
        sender_id: m.sender_id,
        body: '',
        image_url: null,
        audio_mime: m.mime,
        audio_duration_ms: m.duration_ms,
        status: isMine ? 'sent' : 'received',
        created_at: m.created_at,
      },
      unreadDelta,
      opts,
    )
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
    const { sql } = await database()
    const progression: Record<string, number> = { sent: 1, delivered: 2, viewed: 3 }
    const newRank = progression[newStatus] ?? 0
    if (newRank > 0) {
      const rows = (await sql`SELECT status FROM messages WHERE id = ${id}`) as { status: string }[]
      const current = rows[0]?.status
      const currentRank = progression[current ?? ''] ?? 0
      if (newRank < currentRank) return
    }
    if (createdAt) {
      await sql`UPDATE messages SET status = ${newStatus}, created_at = ${createdAt} WHERE id = ${id}`
    } else {
      await sql`UPDATE messages SET status = ${newStatus} WHERE id = ${id}`
    }
    if (opts.refresh !== false) {
      await refreshChats()
      await refreshMessages()
    }
  }

  // In-flight sync, keyed by user id so concurrent callers (plugin + socket
  // connect) share one request and a slow sync for user A doesn't block user B.
  const syncInFlight = new Map<string, Promise<void>>()  

  interface SyncStatusUpdate {
    id: string
    status: Message['status']
  }

  function parseSyncResponse(res: unknown): {
    messages: IncomingMessage[]
    statusUpdates: SyncStatusUpdate[]
  } {
    // Backwards-compat: old deployments returned a bare array.
    if (Array.isArray(res)) {
      return { messages: res as IncomingMessage[], statusUpdates: [] }
    }
    if (res && typeof res === 'object') {
      const r = res as Record<string, unknown>
      const messages = Array.isArray(r.messages)
        ? (r.messages as IncomingMessage[])
        : []
      const statusUpdates = Array.isArray(r.status_updates)
        ? (r.status_updates as SyncStatusUpdate[])
        : []
      return { messages, statusUpdates }
    }
    console.warn('[sync] unexpected /api/messages response:', res)
    return { messages: [], statusUpdates: [] }
  }

  const VALID_STATUS_UPDATES = new Set<Message['status']>(['sent', 'delivered', 'viewed'])

  async function doSyncMessages() {
    if (!user.value) return
    const since = await getLastMessageSyncedAt()
    const res = await api<unknown>('/api/messages', {
      query: since ? { since } : {},
    })

    const { messages: incoming, statusUpdates } = parseSyncResponse(res)
    if (!incoming.length && !statusUpdates.length) return

    // Ascending so the "preview only moves forward" guard ends on the newest.
    const sorted = [...incoming].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    )

    // Messages first — status updates can only apply to rows that exist.
    for (const m of sorted) {
      await receive(m, { refresh: false })
    }

    // Then advance statuses. Guard inside setStatus prevents regressions if a
    // message is already viewed locally and the sync's status update is behind.
    for (const su of statusUpdates) {
      if (!VALID_STATUS_UPDATES.has(su.status)) continue
      await setStatus(su.id, su.status, undefined, { refresh: false })
    }

    // One refresh at the end.
    if (sorted.length) await refreshChats()
    if (openChatId.value) await refreshMessages()

    // Cursor = newest created_at we actually received. Status-only syncs don't
    // advance it (no message time to anchor on). This avoids the clock-skew issue
    // where client "now()" could be ahead of the server and skip messages.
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
      .catch((e) => {
        console.error('[sync] /api/messages failed', e)
      })
      .finally(() => {
        syncInFlight.delete(key)
      })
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

  // Messages saved while offline that still need to be sent
  async function pendingOutgoing() {
    const { sql } = await database()
    return (await sql`
      SELECT m.id, m.body, m.audio_mime, m.audio_duration_ms, c.kind, c.remote_id
      FROM messages m JOIN chats c ON c.id = m.chat_id
      WHERE m.status = 'sending'
      ORDER BY m.created_at ASC
    `) as {
      id: string
      body: string
      audio_mime: string | null
      audio_duration_ms: number | null
      kind: 'direct' | 'group'
      remote_id: string
    }[]
  }

  async function pendingDeliveredIds(): Promise<string[]> {
    if (!user.value) return []
    const { sql } = await database()
    const rows = (await sql`
      SELECT id FROM messages
      WHERE sender_id != ${user.value.id}
        AND status = 'received'
    `) as { id: string }[]
    return rows.map((r) => r.id)
  }

  async function markDelivered(ids: string[]) {
    if (!ids.length) return
    const { sql } = await database()
    for (const id of ids) {
      await sql`UPDATE messages SET status = 'delivered' WHERE id = ${id}`
    }
    if (openChatId.value) await refreshMessages()
  }

  async function pendingViewedIds(chatId: string): Promise<string[]> {
    if (!user.value) return []
    const { sql } = await database()
    const rows = (await sql`
      SELECT id FROM messages
      WHERE chat_id = ${chatId}
        AND sender_id != ${user.value.id}
        AND status != 'viewed'
    `) as { id: string }[]
    return rows.map((r) => r.id)
  }

  async function markViewed(ids: string[]) {
    if (!ids.length) return
    const { sql } = await database()
    for (const id of ids) {
      await sql`UPDATE messages SET status = 'viewed' WHERE id = ${id}`
    }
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
    load, openChat, createDirectChat, receive, receiveVoice, getOpenChatId, addOutgoing, addOutgoingVoice, setStatus, pendingOutgoing, reset,
    syncMessages,
    pendingDeliveredIds, markDelivered, pendingViewedIds, markViewed, directContactIds,
  }
}