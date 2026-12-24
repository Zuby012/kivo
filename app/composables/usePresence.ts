const OFFLINE_GRACE_MS = 3 * 60 * 1000

// Grace-period timers. Module-level (not in useState) because setTimeout handles
// can't be serialized — shared across every usePresence() call.
const offlineTimers = new Map<string, ReturnType<typeof setTimeout>>()

export const usePresence = () => {
  const onlineUsers = useState<Set<string>>('online-users', () => new Set())

  function set(userId: string, online: boolean) {
    const id = String(userId)
    const existingTimer = offlineTimers.get(id)

    if (online) {
      // Online: cancel any pending offline timer, mark online immediately.
      if (existingTimer) {
        clearTimeout(existingTimer)
        offlineTimers.delete(id)
      }
      if (!onlineUsers.value.has(id)) {
        const next = new Set(onlineUsers.value)
        next.add(id)
        onlineUsers.value = next
      }
    } else {
      // Offline signal. Don't flip immediately — start the grace countdown.
      if (existingTimer) return                          // already counting, keep it
      if (!onlineUsers.value.has(id)) return             // never seen online — nothing to do

      const timer = setTimeout(() => {
        offlineTimers.delete(id)
        const next = new Set(onlineUsers.value)
        next.delete(id)
        onlineUsers.value = next
      }, OFFLINE_GRACE_MS)
      offlineTimers.set(id, timer)
    }
  }

  function isOnline(userId: string | null | undefined): boolean {
    if (!userId) return false
    return onlineUsers.value.has(String(userId))
  }

  function clear() {
    for (const t of offlineTimers.values()) clearTimeout(t)
    offlineTimers.clear()
    onlineUsers.value = new Set()
  }

  return { onlineUsers, set, isOnline, clear }
}