<template>
  <div role="status" aria-busy="true" class="h-[calc(100dvh-7rem)] lg:h-[calc(100dvh-6.5rem)]">
    <span class="sr-only">Loading chats…</span>

    <!-- mobile -->
    <div class="flex h-full flex-col lg:hidden">
      <div class="flex items-center justify-between px-1 pb-4">
        <SkeletonBlock class="h-7 w-24 rounded-md" />
        <div class="flex gap-3">
          <SkeletonBlock class="h-11 w-11 rounded-full" />
          <SkeletonBlock class="h-11 w-11 rounded-full" />
        </div>
      </div>
      <SkeletonChatList class="-mx-2" />
    </div>

    <!-- desktop -->
    <div class="hidden h-full gap-4 lg:flex">
      <section class="panel flex w-80 shrink-0 flex-col pt-5 xl:w-96">
        <SkeletonChatList filter-button />
      </section>

      <section class="panel flex min-w-0 flex-1 flex-col overflow-hidden">
        <header class="flex items-center justify-between border-b border-brand-200/10 px-6 py-4">
          <div class="flex items-center gap-3">
            <SkeletonBlock class="h-12 w-12 rounded-full" />
            <div class="space-y-2">
              <SkeletonBlock class="h-4 w-32 rounded-md" />
              <SkeletonBlock class="h-3 w-16 rounded-md" />
            </div>
          </div>
          <div class="flex gap-3">
            <SkeletonBlock v-for="n in 3" :key="n" class="h-11 w-11 rounded-full" />
          </div>
        </header>

        <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-6">
          <SkeletonBlock class="h-14 w-48 rounded-2xl" />
          <SkeletonBlock class="h-14 w-72 self-end rounded-2xl" />
          <SkeletonBlock class="h-14 w-64 rounded-2xl" />
          <SkeletonBlock class="h-56 w-3/4 max-w-md self-end rounded-2xl" />
          <SkeletonBlock class="h-14 w-56 self-end rounded-2xl" />
        </div>

        <div class="flex items-center gap-3 p-5">
          <SkeletonBlock class="h-14 flex-1 rounded-full" />
          <SkeletonBlock class="h-14 w-14 shrink-0 rounded-full" />
        </div>
      </section>
    </div>
  </div>
</template>