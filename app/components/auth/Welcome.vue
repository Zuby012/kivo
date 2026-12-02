<script setup lang="ts">
withDefaults(defineProps<{ title?: string; message?: string }>(), {
  title: 'Welcome to',
  message:
    'Log in to pick up right where you left off. Your people, your conversations and your store are all waiting for you.',
})
</script>

<template>
  <aside
    class="hidden flex-col p-12 text-brand-50 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:self-start xl:p-16"
  >
    <div class="flex items-center gap-3">
      <AppLogo class="h-8 w-8 text-brand-200" />
      <span class="text-2xl font-semibold tracking-tight">Kivo</span>
    </div>
    <div class="mt-24 max-w-md">
      <h1 class="text-4xl font-bold leading-tight xl:text-5xl">
        {{ title }} <span class="text-brand-400">Kivo</span>
      </h1>
      <p class="mt-4 text-lg text-brand-200/80">{{ message }}</p>
    </div>
  </aside>
</template>