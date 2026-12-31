<script setup lang="ts">
const props = defineProps<{ provider: 'apple' | 'google'; lastUsed?: boolean }>()

const route = useRoute()

const config = {
  apple: { label: 'Continue with Apple', href: '/api/auth/oauth/apple' },
  google: { label: 'Continue with Google', href: '/api/auth/oauth/google' },
}

// device_id lives in localStorage — needs the browser. Start as '' for SSR,
// then populate on mount so hydration matches and the link updates before
// the user can click it.
const deviceId = ref<string>('')
onMounted(() => {
  deviceId.value = getOrCreateDeviceId()
})

const cfg = computed(() => {
  const base = config[props.provider]
  const params = new URLSearchParams()

  if (deviceId.value) params.set('device_id', deviceId.value)

  // Preserve redirect from the login page (skip if already applied in
  // an earlier version — the point is only that device_id gets added)
  const redirect = route.query.redirect
  if (typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//')) {
    params.set('redirect', redirect)
  }

  const qs = params.toString()
  return { ...base, href: qs ? `${base.href}?${qs}` : base.href }
})
</script>

<template>
  <a :href="cfg.href" class="oauth">
    <IconApple v-if="provider === 'apple'" class="h-5 w-5" />
    <IconGoogle v-else class="h-5 w-5" />
    {{ cfg.label }}
    <span v-if="lastUsed" class="badge">Last used</span>
  </a>
</template>