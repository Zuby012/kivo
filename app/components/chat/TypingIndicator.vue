<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    text?: string
    frameMs?: number
    holdMs?: number
  }>(),
  {
    text: '...typing',
    frameMs: 80,   // ~12 chars/sec — feels like fast typing
    holdMs: 500,   // pause on the full word before clearing
  },
)

const reduced = import.meta.client
  ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
  : false

const shown = ref(reduced ? props.text : '')
let revealTimer: ReturnType<typeof setInterval> | undefined
let resetTimer: ReturnType<typeof setTimeout> | undefined
let idx = 0

function step() {
  idx++
  shown.value = props.text.slice(0, idx)
  if (idx >= props.text.length) {
    if (revealTimer) {
      clearInterval(revealTimer)
      revealTimer = undefined
    }
    resetTimer = setTimeout(() => {
      shown.value = ''
      idx = 0
      revealTimer = setInterval(step, props.frameMs)
    }, props.holdMs)
  }
}

function start() {
  if (reduced) return
  shown.value = ''
  idx = 0
  revealTimer = setInterval(step, props.frameMs)
}

function stop() {
  if (revealTimer) {
    clearInterval(revealTimer)
    revealTimer = undefined
  }
  if (resetTimer) {
    clearTimeout(resetTimer)
    resetTimer = undefined
  }
}

onMounted(start)
onBeforeUnmount(stop)
</script>

<template>
  <span
    class="relative inline-block whitespace-nowrap"
    role="status"
    :aria-label="text"
  >
    <!-- Invisible full string reserves the width so nothing shifts -->
    <span aria-hidden="true" class="invisible">{{ text }}</span>
    <span
      aria-hidden="true"
      class="absolute left-0 top-0 whitespace-nowrap"
    >{{ shown }}</span>
  </span>
</template>