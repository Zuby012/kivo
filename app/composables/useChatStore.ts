import type { Chat, IncomingMessage, Message } from '~/types/chat'
import { getDb } from '~/utils/localdb'

type Status = 'idle' | 'loading' | 'ready' | 'error'

export const useChatStore = () => {
  const { user } = useAuth()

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
      SELECT id, kind, remote_id, name, image, last_message, last_message_at, unread_count
      FROM chats
      ORDER BY COALESCE(last_message_at, created_at) DESC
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
      SELECT id, chat_id, sender_id, body, image_url, status, created_at
      FROM messages
      WHERE chat_id = ${id}
      ORDER BY created_at ASC
    `) as Message[]
    if (openChatId.value === id) messages.value = rows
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
  async function saveMessage(chatId: string, m: Message, unreadIncrement: number) {
    const { sql, batch } = await database()
    const duplicate = await sql`SELECT id FROM messages WHERE id = ${m.id}`
    if (duplicate.length) return false

    await batch((tx) => [
      tx`INSERT INTO messages (id, chat_id, sender_id, body, image_url, status, created_at)
         VALUES (${m.id}, ${chatId}, ${m.sender_id}, ${m.body}, ${m.image_url ?? null}, ${m.status}, ${m.created_at})`,
      tx`UPDATE chats
         SET last_message = ${m.body || 'Photo'},
             last_message_at = ${m.created_at},
             unread_count = unread_count + ${unreadIncrement}
         WHERE id = ${chatId}`,
    ])

    await refreshChats()
    if (openChatId.value === chatId) await refreshMessages()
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

  async function receive(m: IncomingMessage) {
    const chatId = await findOrCreateChat(m.kind, m.chat, m.chat_name, m.chat_image)
    await saveMessage(
      chatId,
      {
        id: m.id,
        chat_id: chatId,
        sender_id: m.sender_id,
        body: m.body,
        image_url: m.image_url ?? null,
        status: 'received',
        created_at: m.created_at,
      },
      openChatId.value === chatId ? 0 : 1, // no unread badge for the chat you're looking at
    )
  }

  async function setStatus(id: string, newStatus: Message['status'], createdAt?: string) {
    const { sql } = await database()
    if (createdAt) {
      await sql`UPDATE messages SET status = ${newStatus}, created_at = ${createdAt} WHERE id = ${id}`
    } else {
      await sql`UPDATE messages SET status = ${newStatus} WHERE id = ${id}`
    }
    await refreshMessages()
  }

  // Messages saved while offline that still need to be sent
  async function pendingOutgoing() {
    const { sql } = await database()
    return (await sql`
      SELECT m.id, m.body, c.kind, c.remote_id
      FROM messages m JOIN chats c ON c.id = m.chat_id
      WHERE m.status = 'sending'
      ORDER BY m.created_at ASC
    `) as { id: string; body: string; kind: 'direct' | 'group'; remote_id: string }[]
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
    load, openChat, createDirectChat, receive, addOutgoing, setStatus, pendingOutgoing, reset,
  }
}