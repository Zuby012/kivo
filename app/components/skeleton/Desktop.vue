<template>
  <div class="flex h-full">
    <!-- left nav -->
    <aside class="flex w-52 shrink-0 flex-col border-r border-brand-200/10 p-4">
      <div class="mb-8 flex items-center gap-3 px-2 pt-2">
        <SkeletonBlock class="h-9 w-9 rounded-xl" />
        <SkeletonBlock class="h-6 w-20 rounded-md" />
      </div>

      <div class="space-y-2">
        <div
          v-for="n in 4"
          :key="n"
          class="flex items-center gap-3 rounded-xl px-3 py-3"
          :class="n === 1 && 'bg-brand-500/20'"
        >
          <SkeletonBlock class="h-6 w-6 rounded-md" />
          <SkeletonBlock class="h-4 flex-1 rounded-md" />
        </div>
      </div>

      <!-- signed-in user card -->
      <div class="mt-auto flex items-center gap-3 px-2 py-3">
        <SkeletonBlock class="h-10 w-10 shrink-0 rounded-full" />
        <div class="flex-1 space-y-2">
          <SkeletonBlock class="h-3.5 w-24 rounded-md" />
          <SkeletonBlock class="h-3 w-14 rounded-md" />
        </div>
      </div>
    </aside>

    <!-- chat list -->
    <section class="flex w-80 shrink-0 flex-col border-r border-brand-200/10 pt-6 xl:w-96">
      <SkeletonChatList filter-button />
    </section>

    <!-- conversation -->
    <section class="flex min-w-0 flex-1 flex-col">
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

      <!-- message bubbles: incoming left, outgoing right -->
      <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-6">
        <SkeletonBlock class="h-14 w-48 rounded-2xl" />
        <SkeletonBlock class="h-14 w-72 self-end rounded-2xl" />
        <SkeletonBlock class="h-14 w-64 rounded-2xl" />
        <SkeletonBlock class="h-56 w-3/4 max-w-md self-end rounded-2xl" />
        <SkeletonBlock class="h-14 w-56 self-end rounded-2xl" />
      </div>

      <!-- composer -->
      <div class="flex items-center gap-3 p-5">
        <SkeletonBlock class="h-14 flex-1 rounded-full" />
        <SkeletonBlock class="h-14 w-14 shrink-0 rounded-full" />
      </div>
    </section>
  </div>
</template>