<template>
  <div class="min-h-dvh">
    <header class="sticky top-0 z-10 bg-brand-900 shadow-raised">
      <div class="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <NuxtLink to="/" class="flex items-center gap-2">
          <AppLogo class="h-7 w-7 text-brand-200" />
          <span class="text-lg font-bold text-brand-200">Kivo</span>
        </NuxtLink>
      </div>
    </header>
    <main class="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <slot />
    </main>
  </div>
</template>