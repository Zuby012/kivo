export const usePresence = () => {
  const onlineUsers = useState<Set<string>>('online-users', () => new Set())

  function set(userId: string, online: boolean) {
    const next = new Set(onlineUsers.value)
    if (online) next.add(String(userId))
    else next.delete(String(userId))
    onlineUsers.value = next
  }

  function isOnline(userId: string | null | undefined): boolean {
    if (!userId) return false
    return onlineUsers.value.has(String(userId))
  }

  function clear() {
    onlineUsers.value = new Set()
  }

  return { onlineUsers, set, isOnline, clear }
}