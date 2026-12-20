export default defineNuxtPlugin(() => {
  const { user } = useAuth()
  const voice = useVoiceCall()

  watch(
    () => user.value?.id,
    (id) => {
      if (id) void voice.ensureRegistered()
      else voice.destroy()
    },
    { immediate: true },
  )

  if (import.meta.client) {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        // Tab came back to foreground. PeerJS may have been suspended and
        // disconnected silently. Verify the peer is still open; if not, re-register.
        void voice.ensureRegistered()
      }
    })

    window.addEventListener('beforeunload', () => {
      if (voice.status.value !== 'idle') voice.hangUp()
      voice.destroy()
    })
  }
})