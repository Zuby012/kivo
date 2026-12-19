<script setup lang="ts">
const emit = defineEmits<{ close: [] }>()

const voice = useVoiceCall()
const devices = useAudioDevices()

onMounted(async () => {
  await devices.ensurePermission()
  await devices.refresh()
})

const hasMicChoice = computed(() => devices.inputs.value.length > 1)
const hasSpeakerChoice = computed(
  () => devices.canSelectSpeaker.value && devices.outputs.value.length > 1,
)
const nothingToChoose = computed(() => !hasMicChoice.value && !hasSpeakerChoice.value)

function onMicChange(e: Event) {
  const deviceId = (e.target as HTMLSelectElement).value
  if (deviceId) void voice.switchMic(deviceId)
}

function onSpeakerChange(e: Event) {
  const deviceId = (e.target as HTMLSelectElement).value
  if (deviceId) void voice.setSpeaker(deviceId)
}
</script>

<template>
  <div
    class="absolute inset-0 z-10 flex items-end justify-center bg-black/40"
    @click.self="emit('close')"
  >
    <div
      class="w-full max-w-md rounded-t-3xl bg-brand-900 p-5 shadow-raised ring-1 ring-brand-200/15"
    >
      <div class="mb-4 flex items-center justify-between">
        <h3 class="text-lg font-bold">Audio</h3>
        <button
          type="button"
          aria-label="Close"
          class="grid h-9 w-9 place-items-center rounded-full transition hover:bg-brand-700/40"
          @click="emit('close')"
        >
          <Icon name="lucide:x" class="h-5 w-5" />
        </button>
      </div>

      <p v-if="nothingToChoose" class="text-sm text-brand-200/70">
        No audio options to choose from on this device. Your system picks the default
        microphone and speaker.
      </p>

      <div v-else class="space-y-4">
        <div v-if="hasMicChoice">
          <label class="mb-1.5 block text-sm font-medium text-brand-200/90">
            Microphone
          </label>
          <select
            :value="voice.currentMicId.value ?? ''"
            class="w-full rounded-xl bg-brand-700/40 px-4 py-3 text-brand-50 outline-none
                   ring-1 ring-brand-200/15 focus:ring-2 focus:ring-brand-400"
            @change="onMicChange"
          >
            <option value="" disabled>Choose microphone</option>
            <option v-for="d in devices.inputs.value" :key="d.deviceId" :value="d.deviceId">
              {{ d.label || 'Microphone' }}
            </option>
          </select>
        </div>

        <div v-if="hasSpeakerChoice">
          <label class="mb-1.5 block text-sm font-medium text-brand-200/90">
            Speaker
          </label>
          <select
            :value="voice.currentSpeakerId.value ?? ''"
            class="w-full rounded-xl bg-brand-700/40 px-4 py-3 text-brand-50 outline-none
                   ring-1 ring-brand-200/15 focus:ring-2 focus:ring-brand-400"
            @change="onSpeakerChange"
          >
            <option value="" disabled>Choose speaker</option>
            <option v-for="d in devices.outputs.value" :key="d.deviceId" :value="d.deviceId">
              {{ d.label || 'Speaker' }}
            </option>
          </select>
        </div>

        <p
          v-if="!devices.canSelectSpeaker.value && !nothingToChoose"
          class="text-xs text-brand-200/60"
        >
          Speaker selection is only available in Chrome / Edge on desktop. On mobile,
          audio routes through your device's default output.
        </p>
      </div>
    </div>
  </div>
</template>