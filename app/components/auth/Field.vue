<script setup lang="ts">
const props = defineProps<{
  label: string
  type?: string
  optional?: boolean
  required?: boolean
  autocomplete?: string
  placeholder?: string
  inputmode?: 'text' | 'tel' | 'email' | 'numeric'
  max?: string
  error?: string // message shown below the field
  invalid?: boolean // red state without a message (used by the password checklist)
}>()

const model = defineModel<string>({ default: '' })
const id = useId()
const isInvalid = computed(() => !!props.error || !!props.invalid)
</script>

<template>
  <div>
    <label
      :for="id"
      class="mb-1.5 flex items-baseline justify-between px-2 text-sm font-medium
             text-brand-200/90 lg:text-brand-700"
    >
      {{ label }}
      <span v-if="optional" class="text-xs font-normal text-brand-200/50 lg:text-brand-700/50">
        Optional
      </span>
    </label>

    <input
      :id="id"
      v-model="model"
      :type="props.type ?? 'text'"
      :required="required"
      :autocomplete="autocomplete"
      :placeholder="placeholder"
      :inputmode="inputmode"
      :max="max"
      :aria-invalid="isInvalid || undefined"
      :aria-describedby="error ? `${id}-error` : undefined"
      class="field"
      :class="[
        props.type === 'date' ? '[color-scheme:dark] lg:[color-scheme:light]' : '',
        isInvalid ? 'ring-2! ring-red-400! lg:ring-red-500!' : '',
      ]"
    />

    <p v-if="error" :id="`${id}-error`" class="mt-1.5 px-2 text-xs text-red-300 lg:text-red-600">
      {{ error }}
    </p>
  </div>
</template>