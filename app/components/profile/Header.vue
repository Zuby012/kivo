<script setup lang="ts">
interface HeaderUser {
  username: string
  nickname?: string | null
  first_name?: string | null
  last_name?: string | null
  image?: string | null
  bio?: string | null
}

const props = defineProps<{
  user: HeaderUser
  verified?: boolean
  online?: boolean
  editable?: boolean
  posts?: number
  followers?: number
  following?: number
}>()

const name = computed(() => displayName(props.user))
const fmt = (n?: number) => (n === undefined ? '—' : n.toLocaleString())

type Stat = { label: string; value: string; to?: string }
const stats = computed<Stat[]>(() => [
  { label: 'Posts', value: fmt(props.posts) },
  { label: 'Followers', value: fmt(props.followers), to: `/profile/${props.user.id}/followers` },
  { label: 'Following', value: fmt(props.following), to: `/profile/${props.user.id}/following` },
])
</script>

<!-- template unchanged -->

<template>
  <section class="panel overflow-hidden">
    <div class="h-28 bg-linear-to-br from-brand-500/60 via-brand-700/50 to-transparent lg:h-36" />

    <div class="px-5 text-center">
      <div class="relative mx-auto -mt-16 w-fit lg:-mt-20">
        <UiAvatar
          :src="user.image"
          :name="name"
          class="h-32 w-32 text-5xl ring-4 ring-brand-900/70 lg:h-40 lg:w-40 lg:text-6xl"
        />
        <!-- presence dot on mobile, change-photo button on desktop -->
        <span
          v-if="online"
          class="absolute bottom-2 right-2 h-5 w-5 rounded-full bg-green-500 ring-4 ring-brand-900 lg:hidden"
        />
        <NuxtLink
          v-if="editable"
          to="/profile/edit"
          aria-label="Change photo"
          class="absolute bottom-1 right-1 hidden h-10 w-10 place-items-center rounded-full
                bg-brand-700 ring-2 ring-brand-900 transition hover:bg-brand-500 lg:grid"
        >
          <Icon name="lucide:camera" class="h-5 w-5" />
        </NuxtLink>
      </div>

      <h2 class="mt-4 flex items-center justify-center gap-2 text-2xl font-bold lg:text-3xl">
        {{ name }}
        <Icon v-if="verified" name="lucide:badge-check" class="h-6 w-6 text-brand-400" aria-label="Verified" />
      </h2>
      <p class="text-brand-200/70">@{{ user.username }}</p>
      <p v-if="user.bio" class="mt-2 text-brand-50/90">{{ user.bio }}</p>

      <div
        v-if="online"
        class="mt-4 inline-flex items-center gap-2 rounded-full bg-brand-700/40 px-4 py-1.5
              text-sm font-medium ring-1 ring-brand-200/10"
      >
        <span class="h-2.5 w-2.5 rounded-full bg-green-500" />
        Online
      </div>
    </div>

    <dl
      class="mx-4 my-5 grid grid-cols-3 divide-x divide-brand-200/10 rounded-2xl bg-brand-900/40
            py-4 ring-1 ring-brand-200/10 lg:mx-5"
    >
      <template v-for="s in stats" :key="s.label">
        <NuxtLink
          v-if="s.to"
          :to="s.to"
          class="flex flex-col-reverse items-center transition hover:opacity-80"
        >
          <dt class="text-sm text-brand-200/70">{{ s.label }}</dt>
          <dd class="text-xl font-bold">{{ s.value }}</dd>
        </NuxtLink>
        <div v-else class="flex flex-col-reverse items-center">
          <dt class="text-sm text-brand-200/70">{{ s.label }}</dt>
          <dd class="text-xl font-bold">{{ s.value }}</dd>
        </div>
      </template>
    </dl>
  </section>
</template>