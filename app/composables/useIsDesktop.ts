// True at Tailwind's `lg` breakpoint (1024px) and up. Browser-only, false on the server.
export const useIsDesktop = () => {
  const isDesktop = ref(false)

  onMounted(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    isDesktop.value = mq.matches
    const onChange = (e: MediaQueryListEvent) => { isDesktop.value = e.matches }
    mq.addEventListener('change', onChange)
    onBeforeUnmount(() => mq.removeEventListener('change', onChange))
  })

  return isDesktop
}