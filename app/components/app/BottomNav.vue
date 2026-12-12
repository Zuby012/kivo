<script setup lang="ts">
const items = [
  { label: 'Chats', to: '/', icon: 'lucide:message-circle' },
  { label: 'Calls', to: '/calls', icon: 'lucide:phone' },
  { label: 'Communities', to: '/communities', icon: 'lucide:users' },
  { label: 'Profile', to: '/profile', icon: 'lucide:user' },
]
</script>

<template>
  <nav
    aria-label="Main"
    class="fixed inset-x-0 bottom-0 z-40 border-t border-brand-200/10 bg-brand-900/85
           backdrop-blur-md lg:hidden"
  >
    <ul
      class="mx-auto flex max-w-md items-stretch justify-around px-2 pt-2
             pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <li v-for="item in items" :key="item.to" class="flex-1">
        <NuxtLink
          :to="item.to"
          class="flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-medium
                 text-brand-50/60 transition"
          active-class="text-brand-400!"
        >
          <Icon :name="item.icon" class="h-6 w-6" />
          {{ item.label }}
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>