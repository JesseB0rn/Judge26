<script setup lang="ts">
import { t } from '@/i18n'
import { computed, nextTick, ref } from 'vue'
import { snack } from '@/shared/snack'
import type { CalcOp, Ranking } from '@judge26/ranking-engine'
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import BlockDiagram from '@/shared/diagram/BlockDiagram.vue'
import BlockIcon from '@/shared/diagram/BlockIcon.vue'
import BlockList from '@/shared/diagram/BlockList.vue'
import BuilderFrame from '@/shared/diagram/BuilderFrame.vue'
import WireInspector from '@/shared/diagram/WireInspector.vue'
import type { EditorMode } from '@/shared/diagram/types'
import { useBuilderState } from '@/shared/diagram/useBuilderState'
import { parseRankingConfig } from '../lib'
import {
  addCalculation,
  addRound,
  connect,
  disconnect,
  duplicateBlock,
  hints,
  isBuildable,
  issuesByBlock,
  missingRounds,
  OPS,
  removeBlock,
  ROUND_ICON,
  toDiagram,
  toRows,
  type Draft,
} from '../builder'
import RankingConfigEditor from './RankingConfigEditor.vue'
import RankingInspector from './RankingInspector.vue'

/**
 * Editor of a ranking configuration (M3-18): rounds on the left, calculations that combine them,
 * the ranking on the right with its criteria in tie-break order; as a diagram, as a list or as
 * JSON. Lines carry whole results (points with their time). All views edit the same JSON text,
 * with the same validation and one undo history; choosing a team shows its results on every
 * block (M3-16).
 */
const props = defineProps<{
  readonly?: boolean
  ranking?: Ranking
  /** The category's rounds, offered in the Add menu while the configuration lacks them. */
  rounds?: { key: string; label?: string }[]
}>()
const emit = defineEmits<{ save: [] }>()
const text = defineModel<string>({ required: true })
const mode = defineModel<EditorMode>('mode', { default: 'visual' })
const state = useBuilderState(text, () => mode.value === 'json')
const { selected, positions, canUndo, canRedo } = state
const diagramRef = ref<InstanceType<typeof BlockDiagram>>()
const probeTeam = ref('')

const parsed = computed(() => parseRankingConfig(text.value))
const def = computed(() => (isBuildable(parsed.value.definition) ? parsed.value.definition : null))
const empty = computed(() => !text.value.trim())
const probe = computed(() =>
  parsed.value.config ? props.ranking?.entries.find((e) => e.team === probeTeam.value) : undefined,
)

const diagram = computed(() =>
  def.value
    ? toDiagram(def.value, {
        issues: parsed.value.issues,
        probe: probe.value,
        positions: positions.value,
      })
    : { nodes: [], wires: [] },
)
const rows = computed(() => (def.value ? toRows(def.value) : []))
const issueInfo = computed(() =>
  def.value ? issuesByBlock(def.value, parsed.value.issues) : { map: new Map(), general: [] },
)
const selectedBlock = computed(() => {
  const id = selected.value
  if (!def.value || !id || id.startsWith('wire:')) return null
  return diagram.value.nodes.some((n) => n.id === id) ? id : null
})
const selectedWire = computed(() =>
  diagram.value.wires.find((w) => selected.value === `wire:${w.id}`),
)
const roundsToAdd = computed(() => (def.value ? missingRounds(def.value, props.rounds ?? []) : []))
const worthChecking = computed(() => (def.value ? hints(def.value, props.rounds) : []))

function onApply(next: Draft, select?: string | null) {
  state.apply(next, { select, relayout: select !== undefined })
}

function add(result: { def: Draft; key: string }) {
  if (!props.readonly) state.apply(result.def, { select: result.key })
}
const addRoundBlock = (round?: { key: string; label?: string }) =>
  def.value && add(addRound(def.value, round))
const addCalc = (op: CalcOp) => def.value && add(addCalculation(def.value, op))

function duplicate() {
  if (!def.value || !selectedBlock.value) return
  const result = duplicateBlock(def.value, selectedBlock.value)
  if (result) add(result)
}

const canConnect = (from: string, to: string, port: string) =>
  !!def.value && port !== 'enable' && typeof connect(def.value, from, to, port) !== 'string'

function onConnect(from: string, to: string, port: string) {
  if (!def.value || props.readonly) return
  if (port === 'enable') return
  const result = connect(def.value, from, to, port)
  if (typeof result === 'string') snack.error(result)
  else state.apply(result, { select: to })
}

function onDelete(id: string) {
  if (!def.value || props.readonly) return
  if (id.startsWith('wire:')) state.apply(disconnect(def.value, id.slice(5)), { select: null })
  else if (id !== 'ranking') state.apply(removeBlock(def.value, id), { select: null })
}

async function tidy() {
  positions.value = new Map()
  await refit()
}
async function refit() {
  await nextTick()
  diagramRef.value?.open()
}

const blockName = (id: string) => diagram.value.nodes.find((n) => n.id === id)?.title ?? id
const onKeydown = (e: KeyboardEvent) =>
  state.onKeydown(e, { readonly: props.readonly, save: () => emit('save'), duplicate })
</script>

<template>
  <div data-testid="ranking-builder" @keydown="onKeydown">
    <BuilderFrame
      v-model:mode="mode"
      :issue-count="parsed.issues.length"
      :can-undo="canUndo"
      :can-redo="canRedo"
      :readonly="readonly"
      :blocked="!def"
      :inspecting="!!selectedBlock || !!selectedWire"
      :empty="empty"
      :hints="worthChecking"
      @undo="state.undo"
      @redo="state.redo"
      @tidy="tidy"
      @resize="refit"
      @select="selected = $event"
    >
      <template #palette>
        <DropdownMenuLabel>{{ t('administration.audit.areas.rounds') }}</DropdownMenuLabel>
        <DropdownMenuItem
          v-for="r in roundsToAdd.length ? roundsToAdd : [undefined]"
          :key="r?.key ?? ''"
          class="gap-3 py-1.5"
          @select="addRoundBlock(r)"
        >
          <BlockIcon :icon="ROUND_ICON" tone="round" />
          <span class="flex flex-col">
            <span class="font-medium">{{ r ? r.label || r.key : t('teams.mine.round') }}</span>
            <span class="text-xs text-muted-foreground">{{
              r ? t('rankings.builder.roundHint') : t('rankings.builder.newRoundHint')
            }}</span>
          </span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{{ t('rankings.builder.calculations') }}</DropdownMenuLabel>
        <DropdownMenuItem v-for="o in OPS" :key="o.op" class="gap-3 py-1.5" @select="addCalc(o.op)">
          <BlockIcon :icon="o.icon" tone="calc" />
          <span class="flex flex-col">
            <span class="font-medium">{{ o.label }}</span>
            <span class="text-xs text-muted-foreground">{{ o.hint }}</span>
          </span>
        </DropdownMenuItem>
      </template>

      <template #json><RankingConfigEditor v-model="text" :readonly="readonly" /></template>
      <template #blocked>
        <p v-if="empty" class="text-sm text-muted-foreground">
          {{
            t('rankings.builder.empty', {
              generate: t('rankings.view.generate'),
              example: t('rankings.view.example'),
            })
          }}
        </p>
        <p v-else class="text-sm text-danger" role="alert">
          {{
            parsed.syntaxError
              ? t('rankings.builder.syntaxError', { error: parsed.syntaxError })
              : t('rankings.builder.incomplete')
          }}
        </p>
      </template>

      <template v-if="ranking?.entries.length && parsed.config" #context>
        <div class="flex items-center gap-2 text-sm">
          <label for="probe-team">{{ t('rankings.builder.probe') }}</label>
          <NativeSelect id="probe-team" v-model="probeTeam" size="sm">
            <NativeSelectOption value="">{{ t('rankings.builder.none') }}</NativeSelectOption>
            <NativeSelectOption v-for="e in ranking.entries" :key="e.team" :value="e.team">
              {{ e.rank ?? '–' }}. {{ e.name }}
            </NativeSelectOption>
          </NativeSelect>
        </div>
      </template>

      <template #diagram>
        <BlockDiagram
          ref="diagramRef"
          :nodes="diagram.nodes"
          :wires="diagram.wires"
          :readonly="readonly"
          :selected="selected"
          :can-connect="canConnect"
          @select="selected = $event"
          @move="state.move"
          @connect="onConnect"
          @delete="onDelete"
        />
      </template>
      <template #list="{ inline }">
        <BlockList
          :nodes="diagram.nodes"
          :rows="rows"
          :readonly="readonly"
          :selected="selected"
          @select="selected = $event"
          @delete="onDelete"
        >
          <template v-if="inline && def && selectedBlock" #details>
            <RankingInspector
              :key="selectedBlock"
              :def="def"
              :block="selectedBlock"
              :readonly="readonly"
              :errors="issueInfo.map.get(selectedBlock)"
              @apply="onApply"
              @duplicate="duplicate"
            />
          </template>
        </BlockList>
      </template>

      <template #inspector>
        <RankingInspector
          v-if="def && selectedBlock"
          :key="selectedBlock"
          :def="def"
          :block="selectedBlock"
          :readonly="readonly"
          :errors="issueInfo.map.get(selectedBlock)"
          @apply="onApply"
          @duplicate="duplicate"
        />
        <WireInspector
          v-else-if="selectedWire"
          :wire="selectedWire"
          :nodes="diagram.nodes"
          :removable="!readonly"
          @remove="onDelete(`wire:${selectedWire.id}`)"
          @select="selected = $event"
        />
      </template>

      <template #tips>
        <ul class="grid gap-x-6 gap-y-1 text-sm text-muted-foreground sm:grid-cols-2">
          <li>{{ t('rankings.builder.selectHint') }}</li>
          <li>{{ t('rankings.builder.tipConnect') }}</li>
          <li>{{ t('rankings.builder.tipRank') }}</li>
        </ul>
      </template>

      <template #footer>
        <ul
          v-if="def && parsed.issues.length"
          class="flex flex-col gap-1 text-sm text-danger"
          role="alert"
          data-testid="builder-general-issues"
        >
          <li v-for="[id, messages] in issueInfo.map" :key="id">
            <button
              type="button"
              class="text-left underline underline-offset-2 pointer-coarse:min-h-11"
              @click="selected = id"
            >
              {{ blockName(id) }}: {{ messages[0] }}
            </button>
          </li>
          <li v-for="issue in issueInfo.general" :key="issue.path + issue.code">
            <code>{{ issue.path }}</code
            >: {{ issue.message }}
          </li>
        </ul>
      </template>
    </BuilderFrame>
  </div>
</template>
