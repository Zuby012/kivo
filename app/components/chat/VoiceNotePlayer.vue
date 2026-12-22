<script setup lang="ts">
import { getVoiceBlob } from "~/utils/voiceNoteDb";

const props = defineProps<{
  messageId: string;
  durationMs: number;
  mine?: boolean;
}>();

const audioEl = ref<HTMLAudioElement | null>(null);
const playing = ref(false);
const currentTime = ref(0);
const ready = ref(false);
const loading = ref(false);
const error = ref("");
let blobUrl: string | null = null;

const totalDuration = computed(() => Math.max(0, props.durationMs / 1000));

const displayDuration = computed(() => {
  const t = playing.value ? currentTime.value : totalDuration.value;
  const s = Math.floor(t);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
});

const progress = computed(() => {
  if (totalDuration.value === 0) return 0;
  return Math.min(100, (currentTime.value / totalDuration.value) * 100);
});

async function ensureLoaded(): Promise<boolean> {
  if (ready.value && blobUrl) return true;
  if (loading.value) return false;
  loading.value = true;
  try {
    const blob = await getVoiceBlob(props.messageId);
    if (!blob) {
      error.value = "Voice note unavailable";
      return false;
    }
    blobUrl = URL.createObjectURL(blob);
    await nextTick();
    if (audioEl.value) {
      audioEl.value.src = blobUrl;
      audioEl.value.load();
    }
    ready.value = true;
    return true;
  } catch (e) {
    error.value = "Could not load voice note";
    return false;
  } finally {
    loading.value = false;
  }
}

async function toggle() {
  if (!audioEl.value) return;
  if (playing.value) {
    audioEl.value.pause();
    return;
  }
  const ok = await ensureLoaded();
  if (!ok || !audioEl.value) return;
  try {
    await audioEl.value.play();
  } catch (e) {
    error.value = "Could not play";
  }
}

function onTimeUpdate() {
  if (!audioEl.value) return;
  currentTime.value = audioEl.value.currentTime;
}

function onEnded() {
  playing.value = false;
  currentTime.value = 0;
  if (audioEl.value) audioEl.value.currentTime = 0;
}

function onSeek(e: MouseEvent) {
  if (!audioEl.value || !ready.value || totalDuration.value === 0) return;
  const bar = e.currentTarget as HTMLElement;
  const rect = bar.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  audioEl.value.currentTime = ratio * totalDuration.value;
}

onBeforeUnmount(() => {
  if (blobUrl) URL.revokeObjectURL(blobUrl);
});
</script>

<template>
  <div class="flex items-center gap-3">
    <audio
      ref="audioEl"
      preload="none"
      @play="playing = true"
      @pause="playing = false"
      @timeupdate="onTimeUpdate"
      @ended="onEnded"
    />
    <button
      type="button"
      :aria-label="playing ? 'Pause' : 'Play'"
      :disabled="loading"
      class="grid h-10 w-10 shrink-0 place-items-center rounded-full transition active:scale-95 disabled:opacity-60"
      :class="
        mine
          ? 'bg-white/20 text-white hover:bg-white/30'
          : 'bg-brand-500 text-white hover:bg-brand-400'
      "
      @click="toggle"
    >
      <Icon :name="playing ? 'lucide:pause' : 'lucide:play'" class="h-5 w-5" />
    </button>

    <div class="min-w-0 flex-1">
      <div
        class="flex h-2 cursor-pointer items-center rounded-full"
        :class="mine ? 'bg-white/20' : 'bg-brand-200/20'"
        role="slider"
        :aria-valuenow="Math.round(progress)"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-label="`Seek voice note (${displayDuration})`"
        @click="onSeek"
      >
        <div
          class="h-2 rounded-full transition-[width] duration-150"
          :class="mine ? 'bg-white' : 'bg-brand-400'"
          :style="{ width: progress + '%' }"
        />
      </div>
      <p
        v-if="error"
        class="mt-1 text-xs"
        :class="mine ? 'text-red-200' : 'text-red-300'"
      >
        {{ error }}
      </p>
    </div>

    <span
      class="shrink-0 tabular-nums text-xs"
      :class="mine ? 'text-white/75' : 'text-brand-200/70'"
    >
      {{ displayDuration }}
    </span>
  </div>
</template>
