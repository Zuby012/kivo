<script setup lang="ts">
defineProps<{ title: string; compact?: boolean }>()
</script>

<template>
  <main
    class="flex min-h-dvh flex-col lg:items-center lg:justify-center lg:p-8"
    :class="compact && 'px-4 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]'"
  >
    <div
      class="mx-auto w-full max-w-sm lg:mt-0 lg:max-w-md lg:rounded-3xl lg:bg-white lg:p-10 lg:shadow-raised"
      :class="
        compact
          ? 'my-auto rounded-3xl bg-brand-900/70 p-6 shadow-raised ring-1 ring-brand-200/15 backdrop-blur-md lg:ring-0 lg:backdrop-blur-none'
          : 'mt-auto px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]'
      "
    >
      <div
        class="flex items-center justify-center gap-3 text-brand-50 lg:hidden"
        :class="compact ? 'mb-6' : 'mb-16'"
      >
        <AppLogo class="h-8 w-8 text-brand-200" />
        <span class="text-3xl font-semibold tracking-tight">Kivo</span>
      </div>

      <h2
        class="mb-6 text-2xl font-bold"
        :class="compact ? 'text-center text-brand-50 lg:text-left lg:text-brand-900' : 'hidden text-brand-900 lg:block'"
      >
        {{ title }}
      </h2>

      <slot />
    </div>
  </main>
</template>