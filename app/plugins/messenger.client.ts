import { useAuth } from '~/composables/useAuth'
import { useChatStore } from '~/composables/useChatStore';
import { useMessenger } from '~/composables/useMessenger';

export default defineNuxtPlugin(() => {
  const { user } = useAuth()
  const store = useChatStore()
  const messenger = useMessenger()

  watch(
    () => user.value?.id,
    (id) => {
      store.reset()
      if (id) {
        messenger.start()
        void store.syncMessages()
      } else {
        messenger.stop()
      }
    },
    { immediate: true },
  )
})