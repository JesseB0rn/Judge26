<script setup lang="ts">
import { t } from '@/i18n'
import { computed, ref, watch } from 'vue'
import { PlusIcon, Trash2Icon } from '@lucide/vue'
import {
  WRO_2026_ROBOSPORTS,
  validateConfig,
  type BallKind,
  type HeadToHeadConfig,
} from '@judge26/match-engine'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useSubmit } from '@/shared/composables/useSubmit'
import type { CategoryRecord } from '@/shared/types/records'
import { saveHeadToHeadConfig } from '../api'

/**
 * The head-to-head configuration of a category (M12-06): matches per game, ball kinds, game
 * points and the match length range. Empty means the WRO 2026 rules; national rules change it
 * here. The match engine validates it here and again on the server.
 */
const props = defineProps<{ category: CategoryRecord; editable: boolean }>()
const emit = defineEmits<{ saved: [category: CategoryRecord] }>()

interface Draft {
  matchesPerGame: number
  balls: BallKind[]
  win: number
  tie: number
  loss: number
  minSeconds: number
  maxSeconds: number
}

function toDraft(config: HeadToHeadConfig): Draft {
  const length = config.matchLengthMs ?? WRO_2026_ROBOSPORTS.matchLengthMs!
  return {
    matchesPerGame: config.matchesPerGame,
    balls: config.balls.map((b) => ({ ...b })),
    win: config.gamePoints.win,
    tie: config.gamePoints.tie,
    loss: config.gamePoints.loss,
    minSeconds: length.min / 1000,
    maxSeconds: length.max / 1000,
  }
}
function fromDraft(d: Draft): HeadToHeadConfig {
  return {
    schemaVersion: 1,
    matchesPerGame: d.matchesPerGame,
    balls: d.balls.map((b) => ({ ...b })),
    gamePoints: { win: d.win, tie: d.tie, loss: d.loss },
    matchLengthMs: { min: d.minSeconds * 1000, max: d.maxSeconds * 1000 },
  }
}

const current = () => props.category.head_to_head ?? WRO_2026_ROBOSPORTS
const draft = ref<Draft>(toDraft(current()))
watch(
  () => props.category.head_to_head,
  () => (draft.value = toDraft(current())),
)

const config = computed(() => fromDraft(draft.value))
const validation = computed(() => validateConfig(config.value))
const dirty = computed(
  () => JSON.stringify(config.value) !== JSON.stringify(fromDraft(toDraft(current()))),
)
const isDefault = computed(() => !props.category.head_to_head)

const save = useSubmit(
  async (value: HeadToHeadConfig | null) =>
    emit('saved', await saveHeadToHeadConfig(props.category.id, value)),
  { success: () => t('headToHead.config.saved') },
)

function addBall() {
  draft.value.balls.push({
    id: `ball${draft.value.balls.length + 1}`,
    label: '',
    value: 1,
    count: 1,
  })
}
</script>

<template>
  <div class="flex max-w-3xl flex-col gap-4" data-testid="h2h-config">
    <Alert v-if="isDefault">
      <AlertDescription>{{ t('headToHead.config.default') }}</AlertDescription>
    </Alert>
    <fieldset :disabled="!editable" class="flex flex-col gap-4">
      <div class="grid gap-3 sm:grid-cols-3">
        <label class="flex flex-col gap-1 text-sm font-medium">
          {{ t('headToHead.config.matchesPerGame') }}
          <Input v-model.number="draft.matchesPerGame" type="number" min="1" max="15" />
        </label>
        <label class="flex flex-col gap-1 text-sm font-medium">
          {{ t('headToHead.config.minSeconds') }}
          <Input v-model.number="draft.minSeconds" type="number" min="1" />
        </label>
        <label class="flex flex-col gap-1 text-sm font-medium">
          {{ t('headToHead.config.maxSeconds') }}
          <Input v-model.number="draft.maxSeconds" type="number" min="1" />
        </label>
      </div>
      <div class="grid gap-3 sm:grid-cols-3">
        <label
          v-for="key in ['win', 'tie', 'loss'] as const"
          :key="key"
          class="flex flex-col gap-1 text-sm font-medium"
        >
          {{ t(`headToHead.config.points.${key}`) }}
          <Input v-model.number="draft[key]" type="number" />
        </label>
      </div>
      <section class="flex flex-col gap-2">
        <h3 class="font-semibold">{{ t('headToHead.config.balls') }}</h3>
        <p class="text-sm text-muted-foreground">{{ t('headToHead.config.ballsHint') }}</p>
        <div
          v-for="(ball, i) in draft.balls"
          :key="i"
          class="grid grid-cols-[1fr_1fr_6rem_6rem_auto] items-end gap-2"
        >
          <label class="flex flex-col gap-1 text-xs font-medium">
            {{ t('headToHead.config.ballId') }}
            <Input v-model="ball.id" />
          </label>
          <label class="flex flex-col gap-1 text-xs font-medium">
            {{ t('headToHead.config.ballLabel') }}
            <Input v-model="ball.label" />
          </label>
          <label class="flex flex-col gap-1 text-xs font-medium">
            {{ t('headToHead.config.ballValue') }}
            <Input v-model.number="ball.value" type="number" />
          </label>
          <label class="flex flex-col gap-1 text-xs font-medium">
            {{ t('headToHead.config.ballCount') }}
            <Input v-model.number="ball.count" type="number" min="1" />
          </label>
          <Button
            variant="ghost"
            size="icon"
            :aria-label="t('common.delete')"
            :disabled="draft.balls.length < 2"
            @click="draft.balls.splice(i, 1)"
            ><Trash2Icon
          /></Button>
        </div>
        <Button variant="outline" size="sm" class="self-start" @click="addBall"
          ><PlusIcon /> {{ t('headToHead.config.addBall') }}</Button
        >
      </section>
    </fieldset>
    <ul
      v-if="!validation.ok"
      class="list-inside list-disc text-sm text-destructive"
      data-testid="config-issues"
    >
      <li v-for="issue in validation.issues" :key="issue.path + issue.code">
        {{ issue.path }}: {{ issue.message }}
      </li>
    </ul>
    <ErrorAlert :error="save.error.value" />
    <div v-if="editable" class="flex flex-wrap gap-2">
      <Button
        :disabled="!dirty || !validation.ok || save.pending.value"
        @click="save.run(config)"
        >{{ t('headToHead.config.save') }}</Button
      >
      <Button
        v-if="!isDefault"
        variant="outline"
        :disabled="save.pending.value"
        @click="save.run(null)"
        >{{ t('headToHead.config.reset') }}</Button
      >
    </div>
  </div>
</template>
