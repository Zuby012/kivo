const DB_PREFIX = 'kivo-'
const DB_VERSION = 1

export const STORE_CHATS = 'chats'
export const STORE_MESSAGES = 'messages'
export const STORE_META = 'meta'

export interface ChatRow {
  id: string
  kind: 'direct' | 'group'
  remote_id: string
  name: string
  image: string | null
  last_message: string | null
  last_message_at: string | null
  last_message_sender_id: string | null
  last_message_status: string | null
  last_message_id: string | null
  unread_count: number
  created_at: string
}

export interface MessageRow {
  id: string
  chat_id: string
  sender_id: string
  body: string
  image_url: string | null
  audio_mime: string | null
  audio_duration_ms: number | null
  status: string
  created_at: string
}

export interface MetaRow {
  key: string
  value: string
}

const dbPromises = new Map<string, Promise<IDBDatabase>>()

export function getDb(userId: string): Promise<IDBDatabase> {
  let p = dbPromises.get(userId)
  if (!p) {
    p = openDb(userId)
    dbPromises.set(userId, p)
    p.catch(() => dbPromises.delete(userId))
  }
  return p
}

function openDb(userId: string): Promise<IDBDatabase> {
  if (!import.meta.client) throw new Error('IndexedDB is only available in the browser')
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(`${DB_PREFIX}${userId}`, DB_VERSION)

    req.onupgradeneeded = () => {
      const db = req.result

      if (!db.objectStoreNames.contains(STORE_CHATS)) {
        const chats = db.createObjectStore(STORE_CHATS, { keyPath: 'id' })
        chats.createIndex('remote_id_kind', ['remote_id', 'kind'], { unique: true })
      }

      if (!db.objectStoreNames.contains(STORE_MESSAGES)) {
        const messages = db.createObjectStore(STORE_MESSAGES, { keyPath: 'id' })
        messages.createIndex('chat_id', 'chat_id')
        messages.createIndex('status', 'status')
      }

      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' })
      }
    }

    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('IndexedDB open blocked — close other tabs'))
  })
}

export function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export function txPromise(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'))
  })
}