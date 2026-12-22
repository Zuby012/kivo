import type { SQLocal } from "sqlocal";

const databases = new Map<string, Promise<SQLocal>>();

// One database file per user, so accounts on the same browser never share chats.
export function getDb(userId: string): Promise<SQLocal> {
  let db = databases.get(userId);
  if (!db) {
    db = openDb(userId);
    databases.set(userId, db);
    db.catch(() => databases.delete(userId)); // let a later call try again
  }
  return db;
}

async function openDb(userId: string): Promise<SQLocal> {
  if (!import.meta.client)
    throw new Error("The local database only exists in the browser");

  const { SQLocal: Client } = await import("sqlocal");
  const db = new Client(`kivo-${userId}.sqlite3`);

  await db.batch((sql) => [
    sql`CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      remote_id TEXT NOT NULL,
      name TEXT NOT NULL,
      image TEXT,
      last_message TEXT,
      last_message_at TEXT,
      unread_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE (kind, remote_id)
    )`,
    sql`CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      body TEXT NOT NULL,
      image_url TEXT,
      audio_mime TEXT,
      audio_duration_ms INTEGER,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    sql`CREATE INDEX IF NOT EXISTS messages_chat_time ON messages (chat_id, created_at)`,
    sql`CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`,
  ]);
    const cols = (await db.sql`PRAGMA table_info(messages)`) as { name: string }[]
  if (!cols.some((c) => c.name === 'audio_mime')) {
    await db.sql`ALTER TABLE messages ADD COLUMN audio_mime TEXT`
  }
  if (!cols.some((c) => c.name === 'audio_duration_ms')) {
    await db.sql`ALTER TABLE messages ADD COLUMN audio_duration_ms INTEGER`
  }
  
  await migrateSenderIdToText(db)

  return db;
}

async function migrateSenderIdToText(db: SQLocal) {
  const cols = (await db.sql`PRAGMA table_info(messages)`) as { name: string; type: string }[]
  const senderId = cols.find((c) => c.name === 'sender_id')
  // Fresh DBs already create it as TEXT → nothing to do.
  if (!senderId || senderId.type.toUpperCase() === 'TEXT') return

  await db.batch((sql) => [
    sql`CREATE TABLE messages_new (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      body TEXT NOT NULL,
      image_url TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    sql`INSERT INTO messages_new (id, chat_id, sender_id, body, image_url, status, created_at)
        SELECT id, chat_id, CAST(sender_id AS TEXT), body, image_url, status, created_at
        FROM messages`,
    sql`DROP TABLE messages`,
    sql`ALTER TABLE messages_new RENAME TO messages`,
    sql`CREATE INDEX IF NOT EXISTS messages_chat_time ON messages (chat_id, created_at)`,
  ])
}