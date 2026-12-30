<script setup lang="ts">
interface Device {
  device_id: string
  name: string
  public_key: string
  created_at: string
  last_seen_at: string
}

definePageMeta({ middleware: 'auth' })
useHead({ title: 'Devices · Kivo' })

const api = useApi()
const keys = useKeys()
const router = useRouter()

const devices = ref<Device[]>([])
const loading = ref(true)
const error = ref('')
const myDeviceId = ref<string | null>(null)
const busy = reactive<Record<string, boolean>>({})

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [list, myId] = await Promise.all([
      api<{ devices: Device[] }>('/api/devices'),
      keys.getMyDeviceId(),
    ])
    devices.value = list.devices
    myDeviceId.value = myId
  } catch (e) {
    error.value = apiErrorMessage(e, 'Could not load devices.')
  } finally {
    loading.value = false
  }
}

onMounted(load)

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const min = Math.floor(diff / 60000)
  if (min < 1) return 'Just now'
  if (min < 60) return `${min} minute${min === 1 ? '' : 's'} ago`
  const hours = Math.floor(min / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`
  return new Date(iso).toLocaleDateString()
}

async function revoke(device: Device) {
  if (busy[device.device_id]) return
  const isCurrent = device.device_id === myDeviceId.value

  const confirmMsg = isCurrent
    ? 'This is your current device. Revoking it will sign you out immediately. Continue?'
    : `Revoke "${device.name}"? Messages sent to you won't be encrypted for it anymore.`
  if (!confirm(confirmMsg)) return

  busy[device.device_id] = true
  try {
    await api(`/api/devices/${device.device_id}`, { method: 'DELETE' })

    if (isCurrent) {
      // Server broadcast a device:revoked event which will wipe us — but
      // in case it hasn't arrived, force it ourselves.
      const { wipeRevokedDevice } = await import('~/utils/revocation')
      await wipeRevokedDevice()
      return
    }

    await load()
  } catch (e) {
    error.value = apiErrorMessage(e, 'Could not revoke device.')
  } finally {
    busy[device.device_id] = false
  }
}

function goBack() {
  if (window.history.length > 1) router.back()
  else navigateTo('/profile')
}
</script>

<template>
  <div class="space-y-4">
    <header class="relative flex items-center justify-between py-2">
      <button
        type="button"
        aria-label="Go back"
        class="grid h-10 w-10 place-items-center rounded-full transition hover:bg-brand-700/30"
        @click="goBack"
      >
        <Icon name="lucide:chevron-left" class="h-6 w-6" />
      </button>
      <h1 class="pointer-events-none absolute inset-x-0 text-center text-lg font-bold">
        Devices
      </h1>
      <span class="w-10" />
    </header>

    <p class="px-2 text-sm text-brand-200/70">
      Devices that can decrypt messages sent to you. Revoking a device stops
      future messages from being encrypted for it.
    </p>

    <div
      v-if="loading"
      role="status"
      aria-busy="true"
      class="space-y-2"
    >
      <div v-for="n in 3" :key="n" class="panel flex items-center gap-4 p-4">
        <SkeletonBlock class="h-10 w-10 rounded-full" />
        <div class="flex-1 space-y-2">
          <SkeletonBlock class="h-4 w-40 rounded-md" />
          <SkeletonBlock class="h-3 w-24 rounded-md" />
        </div>
      </div>
    </div>

    <div
      v-else-if="error"
      role="alert"
      class="panel flex flex-col items-center gap-3 p-6 text-center"
    >
      <Icon name="lucide:triangle-alert" class="h-8 w-8 text-red-300" />
      <p class="font-semibold">{{ error }}</p>
      <button type="button" class="btn-primary" @click="load">Try again</button>
    </div>

    <div v-else-if="!devices.length" class="panel p-8 text-center">
      <Icon name="lucide:monitor-smartphone" class="mx-auto h-10 w-10 text-brand-400" />
      <p class="mt-4 text-sm text-brand-200/70">No devices registered yet.</p>
    </div>

    <ul v-else class="space-y-2">
      <li v-for="device in devices" :key="device.device_id" class="panel p-4">
        <div class="flex items-center gap-4">
          <span
            class="grid h-10 w-10 shrink-0 place-items-center rounded-full"
            :class="
              device.device_id === myDeviceId
                ? 'bg-brand-400 text-brand-900'
                : 'bg-brand-700/40 text-brand-200'
            "
          >
            <Icon name="lucide:monitor-smartphone" class="h-5 w-5" />
          </span>

          <div class="min-w-0 flex-1">
            <p class="flex items-center gap-2 truncate font-semibold">
              {{ device.name }}
              <span
                v-if="device.device_id === myDeviceId"
                class="rounded-full bg-brand-400/30 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-200"
              >
                This device
              </span>
            </p>
            <p class="text-xs text-brand-200/70">
              Last seen {{ relativeTime(device.last_seen_at) }}
            </p>
          </div>

          <button
            type="button"
            :disabled="busy[device.device_id]"
            class="shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition
                   disabled:opacity-60"
            :class="
              device.device_id === myDeviceId
                ? 'bg-red-600/80 text-white hover:bg-red-600'
                : 'bg-red-500/20 text-red-200 ring-1 ring-red-400/40 hover:bg-red-500/30'
            "
            @click="revoke(device)"
          >
            {{ busy[device.device_id] ? 'Revoking…' : 'Revoke' }}
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>