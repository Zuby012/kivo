<script setup lang="ts">
defineProps<{ title?: string }>()
defineEmits<{ logout: [] }>()

const items = [
  { label: 'Edit Profile', to: '/profile/edit', icon: 'lucide:pencil' },
  { label: 'Devices', to: '/settings/devices', icon: 'lucide:monitor-smartphone' },
  { label: 'Account Settings', to: '/settings/account', icon: 'lucide:settings' },
  { label: 'Notifications', to: '/settings/notifications', icon: 'lucide:bell' },
  { label: 'Privacy & Security', to: '/settings/privacy', icon: 'lucide:shield' },
  { label: 'Help & Support', to: '/help', icon: 'lucide:circle-help' },
]
</script>

<template>
  <section class="panel p-3 lg:p-5">
    <h3 v-if="title" class="mb-3 hidden px-2 text-xl font-bold lg:block">{{ title }}</h3>

    <ul class="divide-y divide-brand-200/10 rounded-2xl bg-brand-900/30">
      <li v-for="item in items" :key="item.to">
        <NuxtLink
          :to="item.to"
          class="flex items-center gap-4 px-4 py-4 transition hover:bg-brand-700/25"
        >
          <Icon :name="item.icon" class="h-6 w-6 text-brand-200" />
          <span class="flex-1">{{ item.label }}</span>
          <Icon name="lucide:chevron-right" class="h-5 w-5 text-brand-200/60" />
        </NuxtLink>
      </li>
    </ul>

    <button type="button" class="btn-danger mt-4 w-full gap-2" @click="$emit('logout')">
      <Icon name="lucide:log-out" class="h-5 w-5" />
      Log Out
    </button>
  </section>
</template>