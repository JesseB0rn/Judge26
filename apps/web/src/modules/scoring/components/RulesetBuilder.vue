<script setup lang="ts">
import { t } from '@/i18n'
import { computed, nextTick, ref } from 'vue'
import { snack } from '@/shared/snack'
import type { Explanation } from '@judge26/scoring-engine'
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import BlockDiagram from '@/shared/diagram/BlockDiagram.vue'
import BlockIcon from '@/shared/diagram/BlockIcon.vue'
import BlockList from '@/shared/diagram/BlockList.vue'
import BuilderFrame from '@/shared/diagram/BuilderFrame.vue'
import WireInspector from '@/shared/diagram/WireInspector.vue'
import type { EditorMode } from '@/shared/diagram/types'
import { useBuilderState } from '@/shared/diagram/useBuilderState'
import { parseRuleset } from '../lib'
import {
  addNode,
  connect,
  disconnectCondition,
  duplicateNode,
  isBuildable,
  issuesByNode,
  nodeAt,
  PALETTE,
  removeNode,
  targetGroup,
  toDiagram,
  toRows,
  type Draft,
  type PaletteItem,
} from '../builder'
import RulesetEditor from './RulesetEditor.vue'
import ScoringInspector from './ScoringInspector.vue'

/**
 * Editor of a ruleset (M2-15): criteria on the left, groups that combine them, the total on the
 * right; as a diagram, as a list or as JSON. Lines carry points; dashed violet lines into the
 * top of a block are conditions. All views edit the same JSON text (v-model), with the same
 * validation and one undo history.
 */
const props = defineProps<{ readonly?: boolean; explanation?: Explanation }>()
const emit = defineEmits<{ save: [] }>()
const text = defineModel<string>({ required: true })
const mode = defineModel<EditorMode>('mode', { default: 'visual' })
const state = useBuilderState(text, () => mode.value === 'json')
const { selected, positions, canUndo, canRedo } = state
const diagramRef = ref<InstanceType<typeof BlockDiagram>>()

const parsed = computed(() => parseRuleset(text.value))
const def = computed(() => (isBuildable(parsed.value.definition) ? parsed.value.definition : null))

const diagram = computed(() =>
  def.value
    ? toDiagram(def.value, {
        issues: parsed.value.issues,
        explanation: parsed.value.ruleset ? props.explanation : undefined,
        positions: positions.value,
      })
    : { nodes: [], wires: [] },
)
const rows = computed(() => (def.value ? toRows(def.value) : []))
const issueInfo = computed(() =>
  def.value ? issuesByNode(def.value, parsed.value.issues) : { map: new Map(), general: [] },
)
const selectedNode = computed(() => {
  const key = selected.value
  if (!def.value || key === null || key.startsWith('wire:')) return null
  return nodeAt(def.value, key) ? key : null
})
const selectedWire = computed(() =>
  diagram.value.wires.find((w) => selected.value === `wire:${w.id}`),
)

const criteria = PALETTE.filter((p) => p.type !== 'group')
const groups = PALETTE.filter((p) => p.type === 'group')
/** The group new blocks go into, named in the menu so nobody has to guess. */
const target = computed(() => (def.value ? targetGroup(def.value, selectedNode.value) : ''))
const targetName = computed(
  () => (def.value && nodeAt(def.value, target.value)?.label) || t('judging.sheet.total'),
)

/** Inspector edits: a new selection (key given) means blocks moved, so re-layout. */
function onApply(next: Draft, key?: string | null) {
  state.apply(next, { select: key, relayout: key !== undefined })
}

function add(item: PaletteItem) {
  if (!def.value || props.readonly) return
  const result = addNode(def.value, item.type, target.value, item.aggregate, item.distribute)
  state.apply(result.def, { select: result.key })
}

function duplicate() {
  if (!def.value || props.readonly || selectedNode.value === null) return
  const result = duplicateNode(def.value, selectedNode.value)
  if (result) state.apply(result.def, { select: result.key })
}

const canConnect = (from: string, to: string, port: string) =>
  !!def.value && typeof connect(def.value, from, to, port) !== 'string'

function onConnect(from: string, to: string, port: string) {
  if (!def.value || props.readonly) return
  const result = connect(def.value, from, to, port)
  if (typeof result === 'string') snack.error(result)
  else state.apply(result, { select: port === 'enable' ? to : null })
}

function onDelete(id: string) {
  if (!def.value || props.readonly) return
  if (id.startsWith('wire:cond:')) {
    // wire:cond:<target key>:<ref id>
    const [, , target, ref] = id.split(':')
    state.apply(disconnectCondition(def.value, target!, ref!), { select: null })
  } else if (id.startsWith('wire:data:')) {
    snack.info(t('scoring.builder.mustBeWired'))
  } else if (id !== '') {
    state.apply(removeNode(def.value, id), { select: null })
  }
}

async function tidy() {
  positions.value = new Map()
  await nextTick()
  diagramRef.value?.open()
}
async function refit() {
  await nextTick()
  diagramRef.value?.open()
}

const onKeydown = (e: KeyboardEvent) =>
  state.onKeydown(e, { readonly: props.readonly, save: () => emit('save'), duplicate })
</script>

<template>
  <div data-testid="ruleset-builder" @keydown="onKeydown">
    <BuilderFrame
      v-model:mode="mode"
      :issue-count="parsed.issues.length"
      :can-undo="canUndo"
      :can-redo="canRedo"
      :readonly="readonly"
      :blocked="!def"
      :inspecting="selectedNode !== null || !!selectedWire"
      @undo="state.undo"
      @redo="state.redo"
      @tidy="tidy"
      @resize="refit"
      @select="selected = $event"
    >
      <template #palette>
        <DropdownMenuLabel>{{
          t('scoring.builder.addTo', { group: targetName })
        }}</DropdownMenuLabel>
        <template v-for="(items, i) in [criteria, groups]" :key="i">
          <DropdownMenuSeparator v-if="i" />
          <DropdownMenuItem
            v-for="item in items"
            :key="item.label"
            class="gap-3 py-1.5"
            @select="add(item)"
          >
            <BlockIcon :icon="item.icon" :tone="item.tone" />
            <span class="flex flex-col">
              <span class="font-medium">{{ item.label }}</span>
              <span class="text-xs text-muted-foreground">{{ item.hint }}</span>
            </span>
          </DropdownMenuItem>
        </template>
      </template>

      <template #json><RulesetEditor v-model="text" :readonly="readonly" /></template>
      <template #blocked>
        <p class="text-sm text-danger" role="alert">
          {{
            parsed.syntaxError
              ? t('rankings.builder.syntaxError', { error: parsed.syntaxError })
              : t('scoring.builder.noRoot')
          }}
        </p>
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
          <template v-if="inline && def && selectedNode !== null" #details>
            <ScoringInspector
              :key="selectedNode"
              :def="def"
              :node-key="selectedNode"
              :readonly="readonly"
              :errors="issueInfo.map.get(selectedNode)"
              @apply="onApply"
              @duplicate="duplicate"
            />
          </template>
        </BlockList>
      </template>

      <template #inspector>
        <ScoringInspector
          v-if="def && selectedNode !== null"
          :key="selectedNode"
          :def="def"
          :node-key="selectedNode"
          :readonly="readonly"
          :errors="issueInfo.map.get(selectedNode)"
          @apply="onApply"
          @duplicate="duplicate"
        />
        <WireInspector
          v-else-if="selectedWire"
          :wire="selectedWire"
          :nodes="diagram.nodes"
          :removable="!readonly && selectedWire.port === 'enable'"
          :note="
            selectedWire.port === 'enable'
              ? t('scoring.builder.conditionNote')
              : t('scoring.builder.mustBeWired')
          "
          @remove="onDelete(`wire:${selectedWire.id}`)"
          @select="selected = $event"
        />
      </template>

      <template #tips>
        <ul class="grid gap-x-6 gap-y-1 text-sm text-muted-foreground sm:grid-cols-2">
          <li>{{ t('scoring.builder.selectHint') }}</li>
          <li>{{ t('scoring.builder.tipConnect') }}</li>
          <li>{{ t('scoring.builder.tipCondition') }}</li>
          <li>{{ t('scoring.builder.tipValues') }}</li>
        </ul>
      </template>

      <template #footer>
        <ul
          v-if="def && parsed.issues.length"
          class="flex flex-col gap-1 text-sm text-danger"
          role="alert"
          data-testid="builder-general-issues"
        >
          <li v-for="[key, messages] in issueInfo.map" :key="key">
            <button
              type="button"
              class="text-left underline underline-offset-2 pointer-coarse:min-h-11"
              @click="selected = key"
            >
              {{ nodeAt(def, key)?.label || t('judging.sheet.total') }}: {{ messages[0] }}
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
