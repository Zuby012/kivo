<script setup lang="ts">
definePageMeta({ middleware: 'auth' })
useHead({ title: 'Followers · Kivo' })

const route = useRoute()
const router = useRouter()
const userId = computed(() => String(route.params.id))

function goBack() {
  if (window.history.length > 1) router.back()
  else navigateTo(`/profile/${userId.value}`)
}
</script>

<template>
  <div class="flex h-[calc(100dvh-7rem)] flex-col lg:h-[calc(100dvh-6.5rem)]">
    <header class="flex items-center gap-3 pb-4">
      <button
        type="button"
        aria-label="Go back"
        class="grid h-11 w-11 shrink-0 place-items-center rounded-full transition hover:bg-brand-700/30"
        @click="goBack"
      >
        <Icon name="lucide:chevron-left" class="h-6 w-6" />
      </button>
      <h1 class="flex-1 text-xl font-bold">Followers</h1>
    </header>

    <ProfileFollowList :user-id="userId" mode="followers" />
  </div>
</template>