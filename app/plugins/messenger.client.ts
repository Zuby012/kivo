import { useAuth } from '~/composables/useAuth'
import { useChatStore } from '~/composables/useChatStore'
import { useMessenger } from '~/composables/useMessenger'
import { useTyping } from '~/composables/useTyping'

export default defineNuxtPlugin(() => {
  const { user } = useAuth()
  const store = useChatStore()
  const messenger = useMessenger()
  const typing = useTyping()

  watch(
    () => user.value?.id,
    async (id) => {
      store.reset()
      typing.clearAll()
      if (id) {
        messenger.start()
        void store.syncMessages()
      } else {
        // Signal intentional offline before tearing down the socket.
        // The server skips the 3-minute grace on this path.
        messenger.notifyOffline()
        messenger.stop()
      }
      
      if (import.meta.client) {
        window.addEventListener('beforeunload', () => messenger.notifyOffline())
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') messenger.notifyOffline()
        })
      }
    },
    { immediate: true },
  )
})