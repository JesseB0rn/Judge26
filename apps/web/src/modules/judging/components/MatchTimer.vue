<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { PlayIcon, RotateCcwIcon, SquareIcon, TimerIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { haptic } from '@/shared/device'

/**
 * The match timer of a head-to-head match (M12-10): counts down the drawn match length, marks
 * the 10 s start check (6.20) and the 30 s mark (6.32.4), and runs the short 5 s countdowns the
 * judges call (6.30). The time is not part of the score; it lives on this device only.
 */
const props = defineProps<{
  /** The drawn match length; 0 = not drawn yet. */
  lengthMs: number
  now?: () => number
}>()
const now = () => (props.now ?? Date.now)()

const startedAt = ref<number | null>(null)
const stoppedAt = ref<number | null>(null)
const tick = ref(now())
/** The end of a short countdown, if one runs. */
const countdownEnd = ref<number | null>(null)

let timer: ReturnType<typeof setInterval> | undefined
function ensureTicking() {
  clearInterval(timer)
  const running = (startedAt.value !== null && stoppedAt.value === null) || !!countdownEnd.value
  timer = running ? setInterval(() => (tick.value = now()), 100) : undefined
  tick.value = now()
}
onBeforeUnmount(() => clearInterval(timer))

const elapsed = computed(() => {
  if (startedAt.value === null) return 0
  return Math.max(0, (stoppedAt.value ?? tick.value) - startedAt.value)
})
const remaining = computed(() => Math.max(0, props.lengthMs - elapsed.value))
const running = computed(() => startedAt.value !== null && stoppedAt.value === null)
const timeUp = computed(() => props.lengthMs > 0 && running.value && remaining.value === 0)
const countdown = computed(() =>
  countdownEnd.value === null
    ? null
    : Math.ceil(Math.max(0, countdownEnd.value - tick.value) / 1000),
)

watch(timeUp, (up) => {
  if (!up) return
  haptic('stop')
  stoppedAt.value = startedAt.value! + props.lengthMs
  ensureTicking()
})
watch(countdown, (value) => {
  if (value !== 0) return
  haptic('stop')
  countdownEnd.value = null
  ensureTicking()
})

function start() {
  startedAt.value = now()
  stoppedAt.value = null
  haptic('start')
  ensureTicking()
}
function stop() {
  stoppedAt.value = now()
  ensureTicking()
}
function reset() {
  startedAt.value = null
  stoppedAt.value = null
  countdownEnd.value = null
  ensureTicking()
}
function startCountdown(seconds: number) {
  countdownEnd.value = now() + seconds * 1000
  ensureTicking()
}

const seconds = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
const MARKS = [10_000, 30_000]
</script>

<template>
  <div class="flex flex-col gap-2 rounded-lg border p-3" data-testid="match-timer">
    <div class="flex flex-wrap items-center gap-3">
      <TimerIcon class="size-5 text-muted-foreground" aria-hidden="true" />
      <span
        class="display-number text-4xl font-bold tabular-nums"
        :class="timeUp || (stoppedAt && remaining === 0) ? 'text-destructive' : ''"
        aria-live="off"
        data-testid="timer-remaining"
        >{{ lengthMs ? seconds(remaining) : '–:––' }}</span
      >
      <span class="text-sm text-muted-foreground">
        {{
          lengthMs
            ? t('headToHead.helper.lengthOf', { length: seconds(lengthMs) })
            : t('headToHead.helper.drawFirst')
        }}
      </span>
      <div class="ml-auto flex gap-2">
        <Button
          v-if="!running"
          size="touch"
          :disabled="!lengthMs"
          data-testid="timer-start"
          @click="start"
        >
          <PlayIcon /> {{ t('headToHead.helper.start') }}
        </Button>
        <Button v-else size="touch" variant="destructive" @click="stop">
          <SquareIcon /> {{ t('headToHead.helper.stop') }}
        </Button>
        <Button
          size="icon-touch"
          variant="outline"
          :aria-label="t('headToHead.helper.reset')"
          :disabled="startedAt === null"
          @click="reset"
          ><RotateCcwIcon
        /></Button>
      </div>
    </div>
    <!-- Elapsed time with the 10 s and 30 s marks. -->
    <div v-if="lengthMs" class="relative h-2 rounded-full bg-muted" aria-hidden="true">
      <div
        class="h-2 rounded-full bg-primary"
        :style="{ width: `${Math.min(100, (elapsed / lengthMs) * 100)}%` }"
      />
      <span
        v-for="mark in MARKS"
        :key="mark"
        class="absolute -top-1 h-4 w-0.5 bg-foreground"
        :style="{ left: `${(mark / lengthMs) * 100}%` }"
      />
    </div>
    <div class="flex flex-wrap items-center gap-2 text-sm">
      <span v-if="running && elapsed < 10_000" class="font-medium" data-testid="mark-10">{{
        t('headToHead.helper.startCheck')
      }}</span>
      <span v-else-if="running && elapsed >= 30_000" class="text-muted-foreground">{{
        t('headToHead.helper.after30')
      }}</span>
      <span
        v-if="timeUp || (stoppedAt && remaining === 0)"
        class="font-semibold text-destructive"
        >{{ t('headToHead.helper.timeUp') }}</span
      >
      <span class="ml-auto flex items-center gap-2">
        <span
          v-if="countdown !== null"
          class="display-number text-2xl font-bold text-destructive"
          data-testid="countdown"
          >{{ countdown }}</span
        >
        <Button
          v-for="s in [5, 10]"
          :key="s"
          size="sm"
          variant="outline"
          @click="startCountdown(s)"
          >{{ t('headToHead.helper.countdown', { seconds: s }) }}</Button
        >
      </span>
    </div>
  </div>
</template>
