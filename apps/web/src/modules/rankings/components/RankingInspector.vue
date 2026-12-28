<script setup lang="ts">
import { t } from '@/i18n'
import { computed } from 'vue'
import { ArrowDownIcon, ArrowUpIcon, CopyIcon, PlusIcon, Trash2Icon, XIcon } from '@lucide/vue'
import type { Aggregation, CalcOp, Operand, SortKey } from '@judge26/ranking-engine'
import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import BlockIcon from '@/shared/diagram/BlockIcon.vue'
import InspectorField from '@/shared/diagram/InspectorField.vue'
import {
  connect,
  criterionText,
  moveKey,
  moveOperand,
  OPS,
  RANKING_ICON,
  ROUND_ICON,
  opPatch,
  refOf,
  removeBlock,
  removeKey,
  removeOperand,
  setPolicy,
  updateCalculation,
  updateKey,
  updateRanking,
  updateRound,
  updateSettings,
  type Draft,
} from '../builder'

/** Properties of the selected block; every wire of the canvas can be made here as well. */
const props = defineProps<{ def: Draft; block: string; readonly?: boolean; errors?: string[] }>()
const emit = defineEmits<{ apply: [def: Draft, select?: string | null]; duplicate: [] }>()

const kind = computed(() => props.block.split(':')[0] as 'round' | 'calc' | 'ranking')
const index = computed(() => Number(props.block.split(':')[1]))
const round = computed(() => (kind.value === 'round' ? props.def.rounds[index.value] : undefined))
const calc = computed(() =>
  kind.value === 'calc' ? props.def.calculations?.[index.value] : undefined,
)

const look = computed(() =>
  kind.value === 'round'
    ? { icon: ROUND_ICON, tone: 'round' as const }
    : kind.value === 'ranking'
      ? { icon: RANKING_ICON, tone: 'sink' as const }
      : {
          icon: (OPS.find((o) => o.op === calc.value?.op) ?? OPS[0]!).icon,
          tone: 'calc' as const,
        },
)

/** Field and order as one choice in words, e.g. "shortest time". */
const CRITERIA: SortKey[] = [
  { field: 'points', order: 'desc' },
  { field: 'points', order: 'asc' },
  { field: 'time', order: 'asc' },
  { field: 'time', order: 'desc' },
]
const criterionValue = (k: SortKey) => `${k.field}:${k.order}`
const criterion = (value: unknown) =>
  CRITERIA.find((k) => criterionValue(k) === value) ?? CRITERIA[0]!

/** Everything that can be wired: rounds and calculations (not the calculation itself). */
const sources = computed(() => [
  ...props.def.rounds.map((r, i) => ({
    block: `round:${i}`,
    value: `round:${r.key}`,
    label: `${r.label || r.key} (${t('rankings.inspector.roundSuffix')})`,
  })),
  ...(props.def.calculations ?? [])
    .map((c, i) => ({ block: `calc:${i}`, value: `calc:${c.id}`, label: c.label || c.id }))
    .filter((s) => s.block !== props.block),
])
const operandValue = (o: Operand) => `${'round' in o ? 'round' : 'calc'}:${refOf(o)}`
const sourceBlock = (value: string) => sources.value.find((s) => s.value === value)?.block

function wire(source: string, port: number) {
  const from = sourceBlock(source)
  if (!from) return
  const result = connect(props.def, from, props.block, `in${port}`)
  if (typeof result !== 'string') emit('apply', result)
}

const sortKeys = (agg: Partial<Aggregation> | undefined): SortKey[] =>
  agg?.by ?? [
    { field: 'points', order: 'desc' },
    { field: 'time', order: 'asc' },
  ]

// Round attempts aggregation
function setAttempts(patch: Record<string, unknown> | undefined) {
  if (!round.value) return
  if (patch === undefined)
    return emit('apply', updateRound(props.def, index.value, { attempts: undefined }))
  const attempts = { ...(round.value.attempts ?? { op: 'BEST_BY' }), ...patch } as Record<
    string,
    unknown
  >
  for (const k of Object.keys(attempts)) if (attempts[k] === undefined) delete attempts[k]
  emit('apply', updateRound(props.def, index.value, { attempts }))
}

function setBy(
  target: 'calc' | 'attempts',
  current: Partial<Aggregation> | undefined,
  i: number,
  patch: Partial<SortKey> | null,
) {
  let by = [...sortKeys(current)]
  if (patch === null) by = by.filter((_, j) => j !== i)
  else if (i >= by.length) by.push({ field: 'time', order: 'asc', ...patch })
  else by[i] = { ...by[i]!, ...patch }
  const value = by.length ? by : undefined
  if (target === 'calc') emit('apply', updateCalculation(props.def, index.value, { by: value }))
  else setAttempts({ by: value })
}

const option = (value: 'zero' | 'exclude' | 'unranked') => ({
  value,
  get label() {
    return t(`rankings.inspector.policy.${value}`)
  },
})
const policyOptions = {
  missing: [option('zero'), option('exclude'), option('unranked')],
  disqualified: [option('zero'), option('exclude')],
  absent: [option('zero'), option('exclude')],
}
const policy = (name: string) =>
  ((props.def.policies as Record<string, string> | undefined) ?? {})[name] ?? 'zero'

const ordered = (op: CalcOp | undefined) =>
  op === 'BEST_BY' || op === 'WORST_BY' || op === 'SUM_BEST_N'
</script>

<template>
  <div class="flex flex-col gap-4" data-testid="inspector">
    <div class="flex items-center gap-2">
      <BlockIcon v-bind="look" />
      <div class="min-w-0 flex-1">
        <p class="text-xs text-muted-foreground">
          {{
            kind === 'round'
              ? t('teams.mine.round')
              : kind === 'calc'
                ? t('rankings.inspector.calculation')
                : t('categories.ranking')
          }}
        </p>
        <p class="font-semibold">
          {{ round?.label || round?.key || calc?.label || calc?.id || t('rankings.builder.rules') }}
        </p>
      </div>
      <Button
        v-if="kind === 'calc' && !readonly"
        variant="ghost"
        size="icon-sm"
        :aria-label="t('diagram.duplicate')"
        :title="t('diagram.duplicate')"
        @click="emit('duplicate')"
        ><CopyIcon
      /></Button>
      <Button
        v-if="kind !== 'ranking' && !readonly"
        variant="ghost"
        size="icon-sm"
        :aria-label="t('rankings.inspector.deleteBlock')"
        :title="t('rankings.inspector.deleteBlock')"
        @click="emit('apply', removeBlock(def, block), null)"
        ><Trash2Icon
      /></Button>
    </div>

    <ul v-if="errors?.length" class="text-sm text-destructive" role="alert">
      <li v-for="e in errors" :key="e">{{ e }}</li>
    </ul>

    <fieldset :disabled="readonly" class="flex flex-col gap-3">
      <!-- Round -->
      <template v-if="round">
        <InspectorField
          :label="t('rankings.rounds.key')"
          :model-value="round.key"
          :hint="t('rankings.inspector.keyHint')"
          @commit="emit('apply', updateRound(def, index, { key: $event }))"
        />
        <InspectorField
          :label="t('common.label')"
          :model-value="round.label"
          @commit="emit('apply', updateRound(def, index, { label: $event || undefined }))"
        />
        <div class="flex flex-col gap-1">
          <label class="text-xs font-medium text-muted-foreground" :for="`att-${block}`">{{
            t('rankings.inspector.attempts')
          }}</label>
          <NativeSelect
            :id="`att-${block}`"
            class="w-full"
            :model-value="round.attempts?.op ?? ''"
            :aria-label="t('rankings.inspector.attempts')"
            @update:model-value="
              $event
                ? setAttempts(opPatch(round.attempts ?? {}, String($event) as CalcOp))
                : setAttempts(undefined)
            "
          >
            <NativeSelectOption value="">{{
              t('rankings.inspector.bestDefault')
            }}</NativeSelectOption>
            <NativeSelectOption
              v-for="o in OPS.filter((o) => o.op !== 'DIFFERENCE')"
              :key="o.op"
              :value="o.op"
              >{{ o.label }} – {{ o.hint }}</NativeSelectOption
            >
          </NativeSelect>
        </div>
        <InspectorField
          v-if="round.attempts?.op === 'SUM_BEST_N'"
          :label="t('rankings.inspector.nAttempts')"
          type="number"
          :model-value="round.attempts.n"
          @commit="setAttempts({ n: $event })"
        />
      </template>

      <label v-if="round" class="flex items-start gap-2 text-sm pointer-coarse:min-h-11">
        <input
          type="checkbox"
          class="mt-0.5 size-4 accent-primary"
          :checked="round.optional === true"
          @change="
            emit(
              'apply',
              updateRound(def, index, {
                optional: ($event.target as HTMLInputElement).checked || undefined,
              }),
            )
          "
        />
        <span class="flex flex-col"
          >{{ t('rankings.inspector.optional') }}
          <span class="text-xs text-muted-foreground">{{
            t('rankings.inspector.optionalHint')
          }}</span></span
        >
      </label>

      <!-- Calculation -->
      <template v-if="calc">
        <InspectorField
          :label="t('common.label')"
          :model-value="calc.label"
          @commit="emit('apply', updateCalculation(def, index, { label: $event }))"
        />
        <div class="flex flex-col gap-1">
          <label class="text-xs font-medium text-muted-foreground" :for="`op-${block}`">{{
            t('rankings.inspector.operation')
          }}</label>
          <NativeSelect
            :id="`op-${block}`"
            class="w-full"
            :model-value="calc.op"
            :aria-label="t('rankings.inspector.operation')"
            @update:model-value="
              emit('apply', updateCalculation(def, index, opPatch(calc, String($event) as CalcOp)))
            "
          >
            <NativeSelectOption v-for="o in OPS" :key="o.op" :value="o.op"
              >{{ o.label }} – {{ o.hint }}</NativeSelectOption
            >
          </NativeSelect>
        </div>
        <InspectorField
          v-if="calc.op === 'SUM_BEST_N'"
          :label="t('rankings.inspector.nResults')"
          type="number"
          :model-value="calc.n"
          @commit="emit('apply', updateCalculation(def, index, { n: $event }))"
        />

        <!-- Operands: inspector equivalent of the input wires -->
        <div class="flex flex-col gap-1" data-testid="operands">
          <p class="text-xs font-medium text-muted-foreground">
            {{
              calc.op === 'DIFFERENCE'
                ? t('rankings.inspector.operands')
                : t('rankings.inspector.inputs')
            }}
          </p>
          <div v-for="(o, j) in calc.operands" :key="j" class="flex items-center gap-1">
            <NativeSelect
              class="min-w-0 flex-1"
              :model-value="operandValue(o)"
              :aria-label="t('rankings.inspector.input', { n: j + 1 })"
              size="sm"
              @update:model-value="wire(String($event), j)"
            >
              <NativeSelectOption v-for="s in sources" :key="s.value" :value="s.value">{{
                s.label
              }}</NativeSelectOption>
            </NativeSelect>
            <Button
              variant="ghost"
              size="icon-sm"
              :aria-label="t('rankings.inspector.moveInputUp')"
              :disabled="j === 0"
              @click="emit('apply', moveOperand(def, index, j, j - 1))"
              ><ArrowUpIcon
            /></Button>
            <Button
              variant="ghost"
              size="icon-sm"
              :aria-label="t('rankings.inspector.removeInput')"
              @click="emit('apply', removeOperand(def, index, j))"
              ><XIcon
            /></Button>
          </div>
          <NativeSelect
            v-if="calc.op !== 'DIFFERENCE' || calc.operands.length < 2"
            model-value=""
            :aria-label="t('rankings.inspector.addInput')"
            size="sm"
            @update:model-value="$event && wire(String($event), calc.operands.length)"
          >
            <NativeSelectOption value="">{{
              t('rankings.inspector.addInputOption')
            }}</NativeSelectOption>
            <NativeSelectOption v-for="s in sources" :key="s.value" :value="s.value">{{
              s.label
            }}</NativeSelectOption>
          </NativeSelect>
        </div>
      </template>

      <!-- Sort order of BEST_BY / WORST_BY / SUM_BEST_N (calculation or round attempts) -->
      <div
        v-if="(calc && ordered(calc.op)) || (round?.attempts && ordered(round.attempts.op))"
        class="flex flex-col gap-1"
        data-testid="sort-keys"
      >
        <p class="text-xs font-medium text-muted-foreground">
          {{ t('rankings.inspector.bestMeans') }}
        </p>
        <div
          v-for="(k, j) in sortKeys(calc ?? round?.attempts)"
          :key="j"
          class="flex items-center gap-1"
        >
          <NativeSelect
            class="min-w-0 flex-1"
            :model-value="criterionValue(k)"
            :aria-label="t('rankings.inspector.criterion')"
            size="sm"
            @update:model-value="
              setBy(calc ? 'calc' : 'attempts', calc ?? round?.attempts, j, criterion($event))
            "
          >
            <NativeSelectOption
              v-for="c in CRITERIA"
              :key="criterionValue(c)"
              :value="criterionValue(c)"
              >{{ criterionText(c) }}</NativeSelectOption
            >
          </NativeSelect>
          <Button
            variant="ghost"
            size="icon-sm"
            :aria-label="t('rankings.inspector.removeSortKey')"
            @click="setBy(calc ? 'calc' : 'attempts', calc ?? round?.attempts, j, null)"
            ><XIcon
          /></Button>
        </div>
        <Button
          variant="outline"
          size="sm"
          class="self-start"
          @click="
            setBy(calc ? 'calc' : 'attempts', calc ?? round?.attempts, 99, {
              field: 'time',
              order: 'asc',
            })
          "
          ><PlusIcon /> {{ t('rankings.inspector.sortKey') }}</Button
        >
      </div>

      <!-- Ranking: keys (tie-breakers), ties, policies, precision -->
      <template v-if="kind === 'ranking'">
        <div class="flex flex-col gap-2" data-testid="ranking-keys">
          <p class="text-xs font-medium text-muted-foreground">
            {{ t('rankings.inspector.rankBy') }}
          </p>
          <div
            v-for="(k, j) in def.ranking.keys"
            :key="j"
            class="flex flex-col gap-1 rounded-md border p-2"
            :data-key="j"
          >
            <div class="flex items-center gap-1">
              <span class="w-5 text-sm font-semibold tabular-nums">{{ j + 1 }}.</span>
              <NativeSelect
                class="min-w-0 flex-1"
                :model-value="operandValue(k.source)"
                :aria-label="t('rankings.inspector.keySource', { n: j + 1 })"
                size="sm"
                @update:model-value="wire(String($event), j)"
              >
                <NativeSelectOption v-for="s in sources" :key="s.value" :value="s.value">{{
                  s.label
                }}</NativeSelectOption>
              </NativeSelect>
              <Button
                variant="ghost"
                size="icon-sm"
                :aria-label="t('rankings.inspector.moveKeyUp')"
                :disabled="j === 0"
                @click="emit('apply', moveKey(def, j, j - 1))"
                ><ArrowUpIcon
              /></Button>
              <Button
                variant="ghost"
                size="icon-sm"
                :aria-label="t('rankings.inspector.moveKeyDown')"
                :disabled="j === def.ranking.keys.length - 1"
                @click="emit('apply', moveKey(def, j, j + 1))"
                ><ArrowDownIcon
              /></Button>
              <Button
                variant="ghost"
                size="icon-sm"
                :aria-label="t('rankings.inspector.removeKey')"
                @click="emit('apply', removeKey(def, j))"
                ><XIcon
              /></Button>
            </div>
            <div class="grid grid-cols-2 gap-1 pl-6">
              <NativeSelect
                class="col-span-2 w-full"
                :model-value="criterionValue(k)"
                :aria-label="t('rankings.inspector.criterion')"
                size="sm"
                @update:model-value="emit('apply', updateKey(def, j, { ...criterion($event) }))"
              >
                <NativeSelectOption
                  v-for="c in CRITERIA"
                  :key="criterionValue(c)"
                  :value="criterionValue(c)"
                  >{{ criterionText(c) }}</NativeSelectOption
                >
              </NativeSelect>
              <InspectorField
                class="col-span-2"
                :label="t('rankings.inspector.columnLabel')"
                :model-value="k.label"
                @commit="emit('apply', updateKey(def, j, { label: $event || undefined }))"
              />
            </div>
          </div>
          <NativeSelect
            model-value=""
            :aria-label="t('rankings.builder.addKey')"
            size="sm"
            @update:model-value="$event && wire(String($event), def.ranking.keys.length)"
          >
            <NativeSelectOption value="">
              {{
                def.ranking.keys.length
                  ? t('rankings.inspector.addTieBreakerOption')
                  : t('rankings.inspector.addKeyOption')
              }}
            </NativeSelectOption>
            <NativeSelectOption v-for="s in sources" :key="s.value" :value="s.value">{{
              s.label
            }}</NativeSelectOption>
          </NativeSelect>
        </div>

        <div class="flex flex-col gap-1">
          <label class="text-xs font-medium text-muted-foreground" for="ranking-ties">{{
            t('rankings.inspector.ties')
          }}</label>
          <NativeSelect
            id="ranking-ties"
            :model-value="def.ranking.ties ?? 'shared'"
            :aria-label="t('rankings.inspector.ties')"
            @update:model-value="emit('apply', updateRanking(def, { ties: $event }))"
          >
            <NativeSelectOption value="shared">{{
              t('rankings.inspector.tiesShared')
            }}</NativeSelectOption>
            <NativeSelectOption value="name">{{
              t('rankings.inspector.tiesName')
            }}</NativeSelectOption>
          </NativeSelect>
        </div>

        <div class="flex flex-col gap-2" data-testid="policies">
          <p class="text-xs font-medium text-muted-foreground">
            {{ t('rankings.inspector.resultsThatAre') }}
          </p>
          <div
            v-for="(options, name) in policyOptions"
            :key="name"
            class="flex items-center justify-between gap-2 text-sm"
          >
            <span>{{ t(`rankings.inspector.policyName.${name}`) }}</span>
            <NativeSelect
              :model-value="policy(name)"
              :aria-label="t(`rankings.inspector.policyName.${name}`)"
              size="sm"
              @update:model-value="emit('apply', setPolicy(def, name, String($event)))"
            >
              <NativeSelectOption v-for="o in options" :key="o.value" :value="o.value">{{
                o.label
              }}</NativeSelectOption>
            </NativeSelect>
          </div>
        </div>
      </template>

      <details v-if="!round" class="border-t pt-3">
        <summary class="cursor-pointer text-sm font-medium pointer-coarse:min-h-11">
          {{ t('diagram.advanced') }}
        </summary>
        <div class="mt-3">
          <InspectorField
            v-if="calc"
            :label="t('rankings.inspector.id')"
            :model-value="calc.id"
            :hint="t('rankings.inspector.idHint')"
            @commit="emit('apply', updateCalculation(def, index, { id: $event }))"
          />
          <div v-else class="grid grid-cols-2 gap-2">
            <InspectorField
              :label="t('rankings.inspector.precision')"
              type="number"
              :model-value="def.precision"
              placeholder="2"
              @commit="emit('apply', updateSettings(def, { precision: $event }))"
            />
            <InspectorField
              :label="t('rankings.inspector.timeResolution')"
              type="number"
              :model-value="def.timeResolutionMs"
              placeholder="1"
              @commit="emit('apply', updateSettings(def, { timeResolutionMs: $event }))"
            />
          </div>
        </div>
      </details>
    </fieldset>
  </div>
</template>
