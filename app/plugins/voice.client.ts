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
    window.addEventListener('beforeunload', () => {
      if (voice.status.value !== 'idle') voice.hangUp()
      voice.destroy()
    })
  }
})