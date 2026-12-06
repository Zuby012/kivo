<script setup lang="ts">
defineProps<{ loading?: boolean; error?: string }>()

const emit = defineEmits<{
  submit: [credentials: { identifier: string; password: string }]
  back: []
}>()

const identifier = ref('')
const password = ref('')
</script>

<template>
  <form class="space-y-3" @submit.prevent="emit('submit', { identifier, password, client })">
    <input
      v-model="identifier"
      type="text"
      placeholder="Email, phone or username"
      aria-label="Email, phone or username"
      autocomplete="username"
      required
      class="field"
      @input="$emit('clear-error')"
    />
    <input
      v-model="password"
      type="password"
      placeholder="Password"
      aria-label="Password"
      autocomplete="current-password"
      required
      class="field"
    />

    <div class="flex justify-end px-2">
      <NuxtLink
        to="/forgot-password"
        class="text-sm text-brand-200/80 transition hover:text-brand-50
               lg:text-brand-700 lg:hover:text-brand-500"
      >
        Forgot password?
      </NuxtLink>
    </div>

    <AuthErrorMessage v-if="error" :message="error" />

    <button type="submit" :disabled="loading" class="pill-primary disabled:opacity-60">
      {{ loading ? 'Logging in…' : 'Log in' }}
    </button>

    <button
      type="button"
      class="w-full py-2 text-sm text-brand-200/80 lg:hidden"
      @click="emit('back')"
    >
      Back
    </button>
  </form>
</template>