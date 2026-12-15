<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onBeforeUnmount, ref } from 'vue'
import { PauseIcon, PlayIcon, RotateCcwIcon, TimerIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { haptic } from '@/shared/device'

/**
 * The timer of a judging session (M13-05, Future Innovators 7.2): the presentation, then the
 * questions, 5 minutes each by default. It replaces the stopwatch of a run; nothing is recorded,
 * it lives on this device only.
 */
const props = withDefaults(
  defineProps<{
    presentationMs?: number
    questionsMs?: number
    now?: () => number
  }>(),
  { presentationMs: 5 * 60_000, questionsMs: 5 * 60_000 },
)
const now = () => (props.now ?? Date.now)()

/** Time run before the current start, and when the current run started (null = paused). */
const banked = ref(0)
const startedAt = ref<number | null>(null)
const tick = ref(now())
let timer: ReturnType<typeof setInterval> | undefined
onBeforeUnmount(() => clearInterval(timer))

const elapsed = computed(
  () => banked.value + (startedAt.value === null ? 0 : Math.max(0, tick.value - startedAt.value)),
)
const total = computed(() => props.presentationMs + props.questionsMs)
const phase = computed<'ready' | 'presentation' | 'questions' | 'over'>(() => {
  if (elapsed.value === 0 && startedAt.value === null) return 'ready'
  if (elapsed.value < props.presentationMs) return 'presentation'
  if (elapsed.value < total.value) return 'questions'
  return 'over'
})
const remaining = computed(() => {
  if (phase.value === 'questions') return total.value - elapsed.value
  if (phase.value === 'over') return 0
  return props.presentationMs - elapsed.value
})
const running = computed(() => startedAt.value !== null && phase.value !== 'over')

let lastPhase = phase.value
function onTick() {
  tick.value = now()
  if (phase.value !== lastPhase) {
    // The judges hear nothing, so the device buzzes when the questions start and at the end.
    if (phase.value === 'questions' || phase.value === 'over') haptic('stop')
    lastPhase = phase.value
  }
  if (phase.value === 'over') pause()
}

function start() {
  if (running.value || phase.value === 'over') return
  startedAt.value = now()
  tick.value = now()
  clearInterval(timer)
  timer = setInterval(onTick, 250)
}
function pause() {
  if (startedAt.value !== null) banked.value += Math.max(0, now() - startedAt.value)
  startedAt.value = null
  tick.value = now()
  clearInterval(timer)
  timer = undefined
}
/** Skip to the questions (the team finished early). */
function toQuestions() {
  const wasRunning = running.value
  pause()
  banked.value = Math.max(banked.value, props.presentationMs)
  lastPhase = 'questions'
  if (wasRunning) start()
}
function reset() {
  pause()
  banked.value = 0
  lastPhase = 'ready'
}

const clock = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

defineExpose({ start, pause, reset, toQuestions })
</script>

<template>
  <section
    class="flex flex-col gap-3 rounded-lg border p-3"
    :class="{ 'border-warning-edge bg-warning-surface': phase === 'over' }"
    data-testid="presentation-timer"
    :data-phase="phase"
  >
    <header class="flex flex-wrap items-center gap-2">
      <TimerIcon class="size-4 text-muted-foreground" aria-hidden="true" />
      <h2 class="font-semibold">{{ t('judged.timer.title') }}</h2>
      <span class="text-sm text-muted-foreground">{{
        t('judged.timer.split', {
          presentation: Math.round(presentationMs / 60_000),
          questions: Math.round(questionsMs / 60_000),
        })
      }}</span>
    </header>
    <div class="flex flex-wrap items-center gap-4">
      <div class="flex flex-col">
        <span
          class="text-xs font-semibold tracking-wider text-muted-foreground uppercase"
          data-testid="timer-phase"
          >{{ t(`judged.timer.phase.${phase}`) }}</span
        >
        <span class="display-number text-5xl font-bold" data-testid="timer-clock" aria-live="off">{{
          clock(remaining)
        }}</span>
      </div>
      <div class="flex flex-wrap gap-2">
        <Button
          v-if="!running"
          type="button"
          size="touch"
          :disabled="phase === 'over'"
          data-testid="timer-start"
          @click="start"
        >
          <PlayIcon />{{ phase === 'ready' ? t('judged.timer.start') : t('judged.timer.resume') }}
        </Button>
        <Button
          v-else
          type="button"
          size="touch"
          variant="secondary"
          data-testid="timer-pause"
          @click="pause"
        >
          <PauseIcon />{{ t('judged.timer.pause') }}
        </Button>
        <Button
          v-if="phase === 'presentation'"
          type="button"
          size="touch"
          variant="outline"
          data-testid="timer-questions"
          @click="toQuestions"
        >
          {{ t('judged.timer.toQuestions') }}
        </Button>
        <Button
          v-if="phase !== 'ready'"
          type="button"
          size="touch"
          variant="outline"
          :aria-label="t('judged.timer.reset')"
          data-testid="timer-reset"
          @click="reset"
        >
          <RotateCcwIcon />
        </Button>
      </div>
    </div>
  </section>
</template>
