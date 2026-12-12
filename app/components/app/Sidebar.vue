<script setup lang="ts">
const { user } = useAuth()
const name = computed(() => (user.value ? displayName(user.value) : ''))

const items = [
  { label: 'Chats', to: '/', icon: 'lucide:message-circle' },
  { label: 'Calls', to: '/calls', icon: 'lucide:phone' },
  { label: 'Communities', to: '/communities', icon: 'lucide:users' },
  { label: 'Settings', to: '/settings', icon: 'lucide:settings' },
]
</script>

<template>
  <aside
    class="hidden w-60 shrink-0 flex-col border-r border-brand-200/10 bg-brand-900/40 p-4
           backdrop-blur lg:sticky lg:top-0 lg:flex lg:h-dvh"
  >
    <NuxtLink to="/" class="mb-8 flex items-center gap-3 px-3 pt-2">
      <AppLogo class="h-9 w-9" />
      <span class="text-2xl font-bold tracking-tight">Kivo</span>
    </NuxtLink>

    <nav class="space-y-1" aria-label="Main">
      <NuxtLink
        v-for="item in items"
        :key="item.to"
        :to="item.to"
        class="flex items-center gap-3 rounded-xl px-3 py-3 text-brand-50/80 transition
               hover:bg-brand-700/30 hover:text-brand-50"
        active-class="bg-brand-500/25 text-brand-50!"
      >
        <Icon :name="item.icon" class="h-6 w-6" />
        {{ item.label }}
      </NuxtLink>
    </nav>

    <!-- signed-in user, links to the profile -->
    <ClientOnly>
      <NuxtLink
        v-if="user"
        to="/profile"
        class="mt-auto flex items-center gap-3 rounded-xl px-2 py-3 transition hover:bg-brand-700/30"
        active-class="bg-brand-500/25"
      >
        <UiAvatar :src="user.image" :name="name" online class="h-10 w-10 text-base" />
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-semibold">{{ name }}</p>
          <p class="text-xs text-brand-200/70">Online</p>
        </div>
        <Icon name="lucide:chevron-down" class="h-4 w-4 text-brand-200/70" />
      </NuxtLink>
    </ClientOnly>
  </aside>
</template>