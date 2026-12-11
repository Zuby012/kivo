// Counts down from a number of seconds. It tracks the end time instead of
// decrementing a counter, so it stays accurate when the tab is in the background.
export const useCountdown = () => {
  const remaining = ref(0)
  let endsAt = 0
  let timer: ReturnType<typeof setInterval> | undefined

  const active = computed(() => remaining.value > 0)
  const label = computed(() => {
    const m = Math.floor(remaining.value / 60)
    const s = remaining.value % 60
    return `${m}:${String(s).padStart(2, '0')}`
  })

  function stop() {
    if (timer) clearInterval(timer)
    timer = undefined
  }

  function tick() {
    remaining.value = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
    if (remaining.value === 0) stop()
  }

  function start(seconds: number) {
    stop()
    endsAt = Date.now() + Math.max(0, seconds) * 1000
    tick()
    if (remaining.value > 0) timer = setInterval(tick, 250)
  }

  onBeforeUnmount(stop)

  return { remaining, active, label, start }
}