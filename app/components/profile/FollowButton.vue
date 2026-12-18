<script setup lang="ts">
    const props = withDefaults(
    defineProps<{
        isFollowing: boolean
        loading?: boolean
    }>(),
    { loading: false },
    )

    const emit = defineEmits<{ follow: []; unfollow: [] }>()

    function onClick() {
    if (props.loading) return
    if (props.isFollowing) emit('unfollow')
    else emit('follow')
    }
</script>

<template>
  <button
    type="button"
    :disabled="props.loading"
    class="inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3
           font-semibold shadow-card transition active:scale-95 disabled:opacity-60"
    :class="
      props.isFollowing
        ? 'bg-brand-700/40 text-brand-50 ring-1 ring-brand-200/15 hover:bg-brand-700/60'
        : 'bg-brand-400 text-brand-900 hover:bg-brand-200'
    "
    @click="onClick"
  >
    <Icon :name="props.isFollowing ? 'lucide:user-check' : 'lucide:user-plus'" class="h-5 w-5" />
    {{ props.isFollowing ? 'Following' : 'Follow' }}
  </button>
</template>