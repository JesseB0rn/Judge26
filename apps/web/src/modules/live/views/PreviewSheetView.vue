<script setup lang="ts">
import { scrollBehavior } from '@/shared/motion'
import { t } from '@/i18n'
import { computed, ref, shallowRef, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { ArrowLeftIcon, CheckIcon, RotateCcwIcon } from '@lucide/vue'
import {
  compileRuleset,
  evaluate,
  type CompiledRuleset,
  type ScoreValues,
} from '@judge26/scoring-engine'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import PageHeader from '@/shared/components/PageHeader.vue'
import SignatureMoment from '@/shared/components/SignatureMoment.vue'
import { toAppError, type AppError } from '@/shared/api/errors'
import ScoreSheet from '@/modules/scoring/components/ScoreSheet.vue'
import { getPublicPreview } from '../api'
import type { PublicPreview } from '../types'

/**
 * Public score sheet preview: anyone may try the active score sheet of a game whose preview a
 * manager switched on, by link (not bound to an event). Nothing is saved. Finishing a complete sheet plays the signature moment
 * with the total, then offers to reset the sheet for another try.
 */
const props = defineProps<{ rule: string }>()

const preview = shallowRef<PublicPreview>()
const ruleset = shallowRef<CompiledRuleset>()
const error = ref<AppError | null>(null)
const loading = ref(false)

const values = ref<ScoreValues>({})
/** Missing criteria are marked only once the person tried to finish. */
const showMissing = ref(false)
/** The total shown by the signature moment while it plays. */
const moment = ref<number | null>(null)
const resetOpen = ref(false)
const finishedTotal = ref<number | null>(null)

async function load() {
  loading.value = true
  error.value = null
  try {
    const p = await getPublicPreview(props.rule)
    preview.value = p
    ruleset.value = compileRuleset(p.ruleset.definition)
    reset()
  } catch (e) {
    preview.value = undefined
    ruleset.value = undefined
    error.value = toAppError(e)
  } finally {
    loading.value = false
  }
}
watch(() => props.rule, load, { immediate: true })

/** Live total while scoring (draft mode: no "required" noise). */
const result = computed(() =>
  ruleset.value ? evaluate(ruleset.value, values.value, { mode: 'draft' }) : undefined,
)
/** Criteria still missing or invalid, in sheet order (what a judge must fill in to submit). */
const problems = computed(() => {
  if (!ruleset.value) return []
  const order = [...ruleset.value.nodes.keys()]
  return evaluate(ruleset.value, values.value, { mode: 'final' })
    .issues.filter((i) => i.nodeId)
    .sort((a, b) => order.indexOf(a.nodeId!) - order.indexOf(b.nodeId!))
})
const missingIds = computed(() => problems.value.map((i) => i.nodeId!))

function finish() {
  if (problems.value.length) {
    showMissing.value = true
    document
      .querySelector(`[data-node="${missingIds.value[0]}"]`)
      ?.scrollIntoView?.({ behavior: scrollBehavior(), block: 'center' })
    return
  }
  moment.value = result.value?.total ?? 0
}

function momentDone() {
  finishedTotal.value = moment.value
  moment.value = null
  resetOpen.value = true
}

function reset() {
  values.value = {}
  showMissing.value = false
  resetOpen.value = false
  finishedTotal.value = null
  window.scrollTo?.({ top: 0, behavior: scrollBehavior() })
}
</script>

<template>
  <div class="mx-auto flex max-w-2xl flex-col gap-4" data-testid="preview-sheet">
    <Button v-if="preview?.event" as-child variant="ghost" size="sm" class="self-start">
      <RouterLink :to="{ name: 'live-event', params: { id: preview.event.id } }"
        ><ArrowLeftIcon /> {{ t('live.preview.back') }}</RouterLink
      >
    </Button>
    <ErrorAlert :error="error" />
    <Skeleton v-if="!preview && loading" class="h-40 w-full" />
    <template v-if="preview && ruleset && result">
      <PageHeader
        class="mb-0"
        :title="preview.game_rule.name"
        :description="
          preview.event ? `${preview.category.name} · ${preview.event.name}` : preview.category.name
        "
      />
      <p v-if="preview.game_rule.description" class="text-sm text-muted-foreground">
        {{ preview.game_rule.description }}
      </p>
      <Alert>
        <AlertDescription>{{ t('live.preview.notice') }}</AlertDescription>
      </Alert>

      <ScoreSheet
        v-model="values"
        :ruleset="ruleset"
        :result="result"
        :missing="showMissing ? missingIds : []"
      />

      <p
        v-if="showMissing && problems.length"
        class="text-sm text-destructive"
        role="status"
        data-testid="preview-missing"
      >
        {{ t('live.preview.missing', problems.length) }}
      </p>
      <div class="flex flex-wrap justify-end gap-2 pb-6">
        <Button variant="outline" data-testid="preview-reset" @click="reset"
          ><RotateCcwIcon /> {{ t('live.preview.reset') }}</Button
        >
        <Button data-testid="preview-finish" @click="finish"
          ><CheckIcon /> {{ t('live.preview.finish') }}</Button
        >
      </div>
    </template>

    <SignatureMoment v-if="moment !== null" testid="preview-moment" @done="momentDone">
      <span
        class="flex size-16 items-center justify-center rounded-full bg-highlight-foreground text-highlight"
        aria-hidden="true"
      >
        <CheckIcon class="size-9" :stroke-width="3" />
      </span>
      <p class="text-sm font-semibold tracking-wider uppercase">
        {{ t('judging.sheet.total') }}
      </p>
      <p
        class="display-number text-[clamp(5rem,28vw,10rem)] font-bold"
        data-testid="preview-moment-total"
      >
        {{ moment }}
      </p>
      <p v-if="preview" class="max-w-full text-2xl font-semibold break-words">
        {{ preview.game_rule.name }}
      </p>
      <p class="text-lg font-medium">{{ t('live.preview.complete') }}</p>
    </SignatureMoment>

    <Dialog v-model:open="resetOpen">
      <DialogContent class="sm:max-w-md" data-testid="preview-reset-dialog">
        <DialogHeader>
          <DialogTitle>{{ t('live.preview.resetTitle') }}</DialogTitle>
          <DialogDescription>
            {{ t('live.preview.resetDescription', { total: finishedTotal ?? 0 }) }}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" @click="resetOpen = false">{{ t('live.preview.keep') }}</Button>
          <Button data-testid="preview-reset-confirm" @click="reset"
            ><RotateCcwIcon /> {{ t('live.preview.reset') }}</Button
          >
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
