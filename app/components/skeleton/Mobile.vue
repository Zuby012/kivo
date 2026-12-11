<template>
  <div class="relative flex h-full flex-col">
    <!-- header: logo + title, search and add buttons -->
    <div class="flex items-center justify-between px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <div class="flex items-center gap-3">
        <SkeletonBlock class="h-9 w-9 rounded-xl" />
        <SkeletonBlock class="h-6 w-20 rounded-md" />
      </div>
      <div class="flex gap-3">
        <SkeletonBlock class="h-11 w-11 rounded-full" />
        <SkeletonBlock class="h-11 w-11 rounded-full" />
      </div>
    </div>

    <SkeletonChatList />

    <!-- floating compose button -->
    <SkeletonBlock class="absolute bottom-28 right-5 h-14 w-14 rounded-full" />

    <!-- bottom tabs: Chats, Calls, Communities, Settings -->
    <nav
      class="flex items-center justify-around border-t border-brand-200/10 bg-brand-900/60
             px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3"
    >
      <div v-for="n in 4" :key="n" class="flex flex-col items-center gap-2">
        <SkeletonBlock class="h-6 w-6 rounded-md" />
        <SkeletonBlock class="h-2.5 w-12 rounded-md" />
      </div>
    </nav>
  </div>
</template>