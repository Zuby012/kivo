<script setup lang="ts">
const props = withDefaults(
  defineProps<{ length?: number; disabled?: boolean; invalid?: boolean }>(),
  { length: 6 },
)
const model = defineModel<string>({ default: '' })
const emit = defineEmits<{ complete: [code: string] }>()

const inputs: (HTMLInputElement | null)[] = []
const digits = computed(() =>
  Array.from({ length: props.length }, (_, i) => model.value[i] ?? ''),
)

function setCode(code: string) {
  model.value = code
  if (code.length === props.length) emit('complete', code)
}

function focusAt(i: number) {
  inputs[Math.min(Math.max(i, 0), props.length - 1)]?.focus()
}
// Wait for the model to update first, so the focus rule below sees the new length
const focusSoon = (i: number) => nextTick(() => focusAt(i))

function onInput(i: number, e: Event) {
  const el = e.target as HTMLInputElement
  const old = digits.value[i] ?? ''
  const typed = el.value.replace(/\D/g, '')
  el.value = old // the model decides what each box shows

  if (!typed) {
    if (old) {
      setCode(model.value.slice(0, i) + model.value.slice(i + 1))
      focusSoon(i)
    }
    return
  }

  // Autofill can drop all 6 digits into one box; this handles that too
  const fresh = old ? typed.replace(old, '') : typed
  if (!fresh) return
  const next = (model.value.slice(0, i) + fresh + model.value.slice(i + 1)).slice(0, props.length)
  setCode(next)
  focusSoon(Math.min(i + fresh.length, next.length))
}

function onKeydown(i: number, e: KeyboardEvent) {
  if (e.key === 'Backspace') {
    e.preventDefault()
    const target = digits.value[i] ? i : i - 1
    if (target < 0) return
    setCode(model.value.slice(0, target) + model.value.slice(target + 1))
    focusSoon(target)
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    focusAt(i - 1)
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    focusAt(i + 1)
  }
}

function onPaste(e: ClipboardEvent) {
  e.preventDefault()
  const text = (e.clipboardData?.getData('text') ?? '').replace(/\D/g, '').slice(0, props.length)
  if (!text) return
  setCode(text)
  focusSoon(text.length)
}

// Keep the code contiguous: clicking a later empty box jumps to the first empty one
function onFocus(i: number, e: FocusEvent) {
  if (i > model.value.length) return focusAt(model.value.length)
  const el = e.target as HTMLInputElement
  el.select()
}

defineExpose({ focus: () => focusAt(model.value.length) })
</script>

<template>
  <div class="flex justify-center gap-2 sm:gap-3" role="group" aria-label="Verification code">
    <input
      v-for="(digit, i) in digits"
      :key="i"
      :ref="(el) => (inputs[i] = el as HTMLInputElement | null)"
      :value="digit"
      type="text"
      inputmode="numeric"
      pattern="[0-9]*"
      autocomplete="one-time-code"
      :aria-label="`Digit ${i + 1} of ${length}`"
      :disabled="disabled"
      class="h-14 min-w-0 max-w-13 flex-1 rounded-xl border bg-white text-center text-2xl
             font-semibold text-brand-900 shadow-inner outline-none transition
             focus:ring-4 disabled:opacity-60"
      :class="
        invalid
          ? 'border-red-500 focus:border-red-500 focus:ring-red-400/30'
          : 'border-brand-200 focus:border-brand-500 focus:ring-brand-400/30'
      "
      @input="onInput(i, $event)"
      @keydown="onKeydown(i, $event)"
      @paste="onPaste"
      @focus="onFocus(i, $event)"
    />
  </div>
</template>