export const useAudioDevices = () => {
  const inputs = ref<MediaDeviceInfo[]>([])
  const outputs = ref<MediaDeviceInfo[]>([])
  const permissionGranted = ref(false)

  const canSelectSpeaker = computed(
    () => import.meta.client && 'setSinkId' in HTMLAudioElement.prototype,
  )

  async function refresh() {
    if (!import.meta.client || !navigator.mediaDevices?.enumerateDevices) return
    try {
      const all = await navigator.mediaDevices.enumerateDevices()
      inputs.value = all.filter((d) => d.kind === 'audioinput')
      outputs.value = all.filter((d) => d.kind === 'audiooutput')
      permissionGranted.value = inputs.value.some((d) => d.label !== '')
    } catch (e) {
      console.warn('[audio-devices] enumerateDevices failed', e)
    }
  }

  async function ensurePermission() {
    if (permissionGranted.value) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.getTracks().forEach((t) => t.stop())
      await refresh()
    } catch (e) {
      // User denied — device labels stay empty and the picker degrades.
    }
  }

  onMounted(() => {
    refresh()
    if (navigator.mediaDevices) {
      navigator.mediaDevices.addEventListener('devicechange', refresh)
    }
  })

  onBeforeUnmount(() => {
    if (navigator.mediaDevices) {
      navigator.mediaDevices.removeEventListener('devicechange', refresh)
    }
  })

  return { inputs, outputs, permissionGranted, canSelectSpeaker, refresh, ensurePermission }
}