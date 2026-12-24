<script setup lang="ts">
const props = defineProps<{ text: string }>()

// URL alternative first, email second — alternation is ordered, so if both
// could match at the same position the URL wins. That matters for things like
// `https://example.com/?email=me@example.com`, where the URL consumes the
// whole string and the email is not double-matched.
//
// Leading `\b` on the email keeps `me@example.com` from being found inside
// another word (e.g. `fakume@example.com` → we match the whole thing since
// it's one email; but it stops `mailto:me@example.com` from splitting awkwardly).
// No trailing `\b` on the email: `me@example.com123` matches `me@example.com`
// and leaves `123` as text — safer than failing entirely.
const LINK_RE =
  /\b(?:https?:\/\/|www\.)[^\s<>"']+|\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/gi

interface Segment {
  type: 'text' | 'link'
  content: string
  href?: string
}

function countChar(s: string, c: string): number {
  let n = 0
  for (let i = 0; i < s.length; i++) if (s[i] === c) n++
  return n
}

function trimTrailingPunctuation(url: string): string {
  let result = url
  result = result.replace(/[.,;:!?'"]+$/, '')

  const pairs: [string, string][] = [[')', '('], [']', '['], ['}', '{']]
  let changed = true
  while (changed) {
    changed = false
    for (const [close, open] of pairs) {
      if (result.endsWith(close) && countChar(result, close) > countChar(result, open)) {
        result = result.slice(0, -1).replace(/[.,;:!?'"]+$/, '')
        changed = true
      }
    }
  }
  return result
}

function buildHref(matched: string): string {
  if (/^https?:\/\//i.test(matched)) return matched
  if (matched.includes('@')) return `mailto:${matched}`
  return `https://${matched}`
}

function isExternal(href?: string): boolean {
  return !!href && !href.startsWith('mailto:')
}

const segments = computed<Segment[]>(() => {
  const text = props.text
  if (!text) return []

  const result: Segment[] = []
  let lastIndex = 0

  for (const match of text.matchAll(LINK_RE)) {
    const start = match.index!
    const trimmed = trimTrailingPunctuation(match[0])
    if (!trimmed) continue

    if (start > lastIndex) {
      result.push({ type: 'text', content: text.slice(lastIndex, start) })
    }

    result.push({ type: 'link', content: trimmed, href: buildHref(trimmed) })
    lastIndex = start + trimmed.length
  }

  if (lastIndex < text.length) {
    result.push({ type: 'text', content: text.slice(lastIndex) })
  }

  return result
})
</script>

<template>
  <p class="whitespace-pre-wrap break-words">
    <template v-for="(seg, i) in segments" :key="i">
      <a
        v-if="seg.type === 'link'"
        :href="seg.href"
        :target="isExternal(seg.href) ? '_blank' : undefined"
        :rel="isExternal(seg.href) ? 'noopener noreferrer' : undefined"
        class="underline decoration-current/40 underline-offset-2 transition hover:decoration-current"
        @click.stop
      >{{ seg.content }}</a>
      <template v-else>{{ seg.content }}</template>
    </template>
  </p>
</template>