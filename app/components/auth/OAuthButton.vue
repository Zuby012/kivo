<script setup lang="ts">
const props = defineProps<{ provider: 'apple' | 'google'; lastUsed?: boolean }>()

const config = {
  apple: { label: 'Continue with Apple', href: '/api/auth/oauth/apple' },
  google: { label: 'Continue with Google', href: '/api/auth/oauth/google' },
}
const cfg = computed(() => config[props.provider])
</script>

<template>
  <a :href="cfg.href" class="oauth">
    <IconApple v-if="provider === 'apple'" class="h-5 w-5" />
    <IconGoogle v-else class="h-5 w-5" />
    {{ cfg.label }}
    <span v-if="lastUsed" class="badge">Last used</span>
  </a>
</template>