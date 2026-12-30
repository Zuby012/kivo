/**
 * Wipe this device's local state and force logout.
 * Called from: useApi 401 handler, socket `device:revoked` listener,
 * device management page when revoking the current device.
 *
 * Module-level (not a composable) because it's called outside Vue setup
 * context (inside async catch blocks / socket listeners).
 */
export async function wipeRevokedDevice(): Promise<void> {
  // 1. Disconnect socket — import lazily to avoid circular dep
  try {
    const mod = await import('~/composables/useMessenger')
    mod.getSocket?.()?.disconnect()
  } catch {}

  // 2. Invalidate the refresh cookie on the backend (bootstrapping endpoint —
  //    no X-Device-Id required, so this succeeds even though the device is
  //    revoked)
  try {
    await $fetch('/api/auth/logout', { method: 'POST' })
  } catch {}

  // 3. Delete IndexedDB databases (fire-and-forget — the page unload below
  //    closes all connections, which completes the deletion)
  try {
    const userId = localStorage.getItem('kivo-user-id')
    const dbNames = ['kivo-keys-v1', 'kivo-voice-notes']
    if (userId) dbNames.push(`kivo-${userId}`)
    for (const name of dbNames) indexedDB.deleteDatabase(name)
  } catch {}

  // 4. Clear localStorage — removes kivo-user-id, last_login_method, etc.
  try { localStorage.clear() } catch {}

  // 5. Full page reload to /login — clears in-memory session state
  //    (useState) and forces re-auth on the login page
  window.location.href = '/login?reason=device-revoked'
}