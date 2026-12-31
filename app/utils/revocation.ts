export async function wipeRevokedDevice(): Promise<void> {
  // 1. Disconnect socket
  try {
    const mod = await import('~/composables/useMessenger')
    mod.getSocket?.()?.disconnect()
  } catch {}

  // 2. Invalidate refresh cookie on the backend (bootstrapping endpoint — no
  //    X-Device-Id required, so this succeeds even though the device is revoked)
  try {
    await $fetch('/api/auth/logout', { method: 'POST' })
  } catch {}

  // 3. Delete ONLY the current user's data:
  //    - their keypair from kivo-keys-v1 (the DB is keyed by user_id, so other
  //      users who logged in on this browser keep their keypairs intact)
  //    - their chat DB (ciphertexts are undecryptable with the new keypair)
  //    Do NOT delete kivo-keys-v1 wholesale — that would wipe every user's keys.
  //    Do NOT delete kivo-voice-notes — it's shared across users (blobs keyed by
  //    message id); orphaned blobs are harmless.
  try {
    const userId = localStorage.getItem('kivo-user-id')
    if (userId) {
      const { deleteStoredKey } = await import('~/utils/keydb')
      await deleteStoredKey(userId)
      indexedDB.deleteDatabase(`kivo-${userId}`)
    }
  } catch {}

  // 4. Clear this user's session markers from localStorage.
  try {
    localStorage.removeItem('kivo-user-id')
    localStorage.removeItem('kivo-device-id')
  } catch {}

  // 5. Full page reload to /login to clear in-memory state
  window.location.href = '/login?reason=device-revoked'
}