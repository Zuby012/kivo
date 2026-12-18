type Kind = 'direct' | 'group'

const TYPING_TTL_MS = 5000

export const useTyping = () => {
  // chatId → array of userIds currently typing in that chat
  const typingByChat = useState<Record<string, string[]>>('typing-by-chat', () => ({}))

  // Timers live outside reactive state; key = `${chatId}:${userId}`
  const timers = new Map<string, ReturnType<typeof setTimeout>>()

  function resolveChatId(kind: Kind, remoteId: string): string | null {
    const { chats } = useChatStore()
    const chat = chats.value.find((c) => c.kind === kind && c.remote_id === remoteId)
    return chat?.id ?? null
  }

  function markTyping(kind: Kind, remoteId: string, fromUserId: string) {
    const chatId = resolveChatId(kind, remoteId)
    if (!chatId) return // no local chat — nothing to display

    const current = typingByChat.value[chatId] ?? []
    if (!current.includes(fromUserId)) {
      typingByChat.value = { ...typingByChat.value, [chatId]: [...current, fromUserId] }
    }

    // Refresh the expiry timer for this (chat, user) pair
    const key = `${chatId}:${fromUserId}`
    const existing = timers.get(key)
    if (existing) clearTimeout(existing)
    timers.set(
      key,
      setTimeout(() => clearTypingByChatId(chatId, fromUserId), TYPING_TTL_MS),
    )
  }

  function clearTypingByChatId(chatId: string, fromUserId: string) {
    const key = `${chatId}:${fromUserId}`
    const t = timers.get(key)
    if (t) {
      clearTimeout(t)
      timers.delete(key)
    }
    const current = typingByChat.value[chatId] ?? []
    const next = current.filter((id) => id !== fromUserId)
    if (next.length === 0) {
      const { [chatId]: _removed, ...rest } = typingByChat.value
      typingByChat.value = rest
    } else {
      typingByChat.value = { ...typingByChat.value, [chatId]: next }
    }
  }

  function clearTyping(kind: Kind, remoteId: string, fromUserId: string) {
    const chatId = resolveChatId(kind, remoteId)
    if (chatId) clearTypingByChatId(chatId, fromUserId)
  }

  function isTyping(chatId: string): boolean {
    return (typingByChat.value[chatId]?.length ?? 0) > 0
  }

  function clearAll() {
    timers.forEach((t) => clearTimeout(t))
    timers.clear()
    typingByChat.value = {}
  }

  return { typingByChat, markTyping, clearTyping, isTyping, clearAll }
}