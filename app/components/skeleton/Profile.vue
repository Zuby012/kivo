<template>
  <div
    role="status"
    aria-busy="true"
    class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6"
  >
    <span class="sr-only">Loading profile…</span>

    <div class="space-y-4">
      <!-- header card -->
      <div class="panel overflow-hidden">
        <SkeletonBlock class="h-28 w-full lg:h-36" />
        <div class="flex flex-col items-center px-5">
          <SkeletonBlock
            class="-mt-16 h-32 w-32 rounded-full ring-4 ring-brand-900 lg:-mt-20 lg:h-40 lg:w-40"
          />
          <SkeletonBlock class="mt-4 h-7 w-44 rounded-md" />
          <SkeletonBlock class="mt-2 h-4 w-28 rounded-md" />
          <SkeletonBlock class="mt-3 h-4 w-52 rounded-md" />
          <SkeletonBlock class="mt-4 h-8 w-24 rounded-full" />
        </div>
        <div class="mx-4 my-5 grid grid-cols-3 gap-3 lg:mx-5">
          <SkeletonBlock v-for="n in 3" :key="n" class="h-16 rounded-2xl" />
        </div>
      </div>

      <!-- about me (desktop only) -->
      <div class="panel hidden space-y-3 p-5 lg:block">
        <SkeletonBlock class="h-5 w-24 rounded-md" />
        <SkeletonBlock class="h-4 w-full rounded-md" />
        <SkeletonBlock class="h-4 w-3/4 rounded-md" />
      </div>
    </div>

    <!-- options + log out -->
    <div class="panel space-y-2 p-3 lg:p-5">
      <SkeletonBlock v-for="n in 5" :key="n" class="h-14 rounded-2xl" />
      <SkeletonBlock class="mt-2 h-12 rounded-xl" />
    </div>

    <SkeletonBlock class="hidden h-16 rounded-3xl lg:col-span-2 lg:block" />
  </div>
</template>