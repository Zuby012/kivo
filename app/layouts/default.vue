<template>
  <div class="relative isolate min-h-dvh bg-brand-900 text-brand-50 lg:flex">
    <!-- teal glow behind everything -->
    <div
      class="pointer-events-none fixed inset-0 -z-10 bg-linear-to-br from-brand-900 via-brand-900 to-brand-700/50"
    />

    <AppSidebar />

    <div class="flex min-w-0 flex-1 flex-col">
      <AppTopbar />
      <main
        class="mx-auto w-full max-w-6xl flex-1 px-4 pt-[max(1rem,env(safe-area-inset-top))]
               pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:px-8 lg:pb-8 lg:pt-2"
      >
        <slot />
      </main>
    </div>

    <AppBottomNav />
  </div>
</template>