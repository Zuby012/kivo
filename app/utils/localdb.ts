import type { SQLocal } from "sqlocal";

const databases = new Map<number, Promise<SQLocal>>();

// One database file per user, so accounts on the same browser never share chats.
export function getDb(userId: number): Promise<SQLocal> {
  let db = databases.get(userId);
  if (!db) {
    db = openDb(userId);
    databases.set(userId, db);
    db.catch(() => databases.delete(userId)); // let a later call try again
  }
  return db;
}

async function openDb(userId: number): Promise<SQLocal> {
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
      sender_id INTEGER NOT NULL,
      body TEXT NOT NULL,
      image_url TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    sql`CREATE INDEX IF NOT EXISTS messages_chat_time ON messages (chat_id, created_at)`,
    sql`CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`,
  ]);

  return db;
}
