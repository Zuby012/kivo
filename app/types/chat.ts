export interface Chat {
  id: string
  remote_id: string
  name: string
  image: string | null
  kind: 'direct' | 'group'
  last_message: string | null
  last_message_at: string | null
  unread_count: number
  online?: boolean
  last_message_sender_id?: string | null
  last_message_status?: Message['status'] | null
}

export interface Message {
  id: string
  chat_id: string
  sender_id: string
  body: string
  image_url?: string | null
  audio_mime?: string | null
  audio_duration_ms?: number | null
  status: 'sending' | 'sent' | 'delivered' | 'viewed' | 'failed' | 'received'
  created_at: string
}

export type ChatFilter = 'all' | 'unread' | 'groups' | 'direct'

// What the server pushes to the recipient
export interface IncomingMessage {
  id: string // the id the sender generated
  kind: 'direct' | 'group'
  chat: string // direct: the sender's user id, group: the group id
  chat_name: string // direct: the sender's name, group: the group name
  chat_image: string | null
  sender_id: string
  body: string
  image_url?: string | null
  created_at: string
}

export interface IncomingVoice {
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