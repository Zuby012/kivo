import { useAuth } from '~/composables/useAuth'
import { useChatStore } from '~/composables/useChatStore'
import { useMessenger } from '~/composables/useMessenger'
import { usePresence } from '~/composables/usePresence'
import { useKeys } from '~/composables/useKeys'

export default defineNuxtPlugin(() => {
  const { user } = useAuth()
  const store = useChatStore()
  const messenger = useMessenger()
  const keys = useKeys()

  watch(
    () => user.value?.id,
    async (id) => {
      store.reset()
      usePresence().clear()
      keys.clearCaches()

      if (id) {
        try {
          // 1. Ensure this device has a keypair and is registered server-side.
          //    Must complete before the socket connects (handshake sends device_id).
          await keys.ensureKeys()
        } catch (e) {
          console.error('[plugin] could not register device — socket will not start', e)
          // Without a registered device, socket auth would be rejected.
          // User can refresh to retry (ensureKeys runs again on login).
          return
        }

        // 2. Now start socket + load chats + sync
        messenger.start()
        void store.load()
        void store.syncMessages()
      } else {
        messenger.stop()
      }
    },
    { immediate: true },
  )

  if (import.meta.client) {
    window.addEventListener('beforeunload', () => {
      messenger.notifyOffline?.()
    })
  }
})