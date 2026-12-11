<template>
  <div
    role="status"
    aria-busy="true"
    class="fixed inset-0 z-50 overflow-hidden bg-linear-to-br from-brand-900 via-brand-900 to-brand-700/50"
  >
    <span class="sr-only">Loading…</span>
    <div class="h-full lg:hidden"><SkeletonMobile /></div>
    <div class="hidden h-full lg:block"><SkeletonDesktop /></div>
  </div>
</template>