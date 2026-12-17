export interface Chat {
  id: string
  remote_id: string // the other user's id (direct) or the group's id
  name: string
  image: string | null
  kind: 'direct' | 'group'
  last_message: string | null
  last_message_at: string | null
  unread_count: number
  online?: boolean
}

export interface Message {
  id: string
  chat_id: string
  sender_id: number
  body: string
  image_url?: string | null
  status: 'sending' | 'sent' | 'delivered' | 'viewed' | 'failed' | 'received'
  created_at: string // ISO, UTC
}

export type ChatFilter = 'all' | 'unread' | 'groups' | 'direct'

// What the server pushes to the recipient
export interface IncomingMessage {
  id: string // the id the sender generated
  kind: 'direct' | 'group'
  chat: string // direct: the sender's user id, group: the group id
  chat_name: string // direct: the sender's name, group: the group name
  chat_image: string | null
  sender_id: number
  body: string
  image_url?: string | null
  created_at: string
}