<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { DownloadIcon, PrinterIcon, Trash2Icon, UploadIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import EventFrame from '@/modules/events/components/EventFrame.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import QrCode from '@/shared/components/QrCode.vue'
import { isPublicEvent, liveRankingUrl, liveTeamUrl } from '@/modules/live/lib'
import CertificatePrint from '../components/CertificatePrint.vue'
import GameSheetPrint from '../components/GameSheetPrint.vue'
import ParkingLabel from '../components/ParkingLabel.vue'
import { AppError, toAppError } from '@/shared/api/errors'
import { useQueryRefs } from '@/shared/composables/useQueryRefs'
import { confirmAction } from '@/shared/confirm'
import { downloadBlob } from '@/shared/export/download'
import { useSubmit } from '@/shared/composables/useSubmit'
import { getPrintData, savePrintTemplate } from '../api'
import {
  defaultTemplate,
  fillTemplate,
  MAX_TEMPLATE,
  pageDocument,
  PLACEHOLDERS,
  placeholderKey,
  templateFilename,
  templateValues,
} from '../template'
import {
  categoryOf,
  categoryPages,
  certificatePages,
  dayLabel,
  filterTeams,
  gameSheetPages,
  headToHeadRounds,
  roundKeyOptions,
  roundOptions,
  tablePages,
  teamSchedule,
  teamTables,
} from '../lib'
import type { PrintData, PrintoutKind, PrintTeam, TableLayout, TableVariant } from '../types'

/**
 * Print center (M10-31): printouts for the venue, one A4 page per record — robot parking labels
 * and workplace sheets per team (M10-32, M10-33), table assignments per table of a round, or
 * on a single page per category with all its tables
 * (M10-34). Filters by category and day; records can be left out; the browser prints the pages
 * or saves them as PDF, like the reports of M7-07. "Custom template" fills the event's own
 * HTML/CSS page (or the default one) per team.
 */
const props = defineProps<{ id: string }>()

const data = ref<PrintData | null>(null)
const loading = ref(true)
const error = ref<AppError | null>(null)
const { kind, category, day, round, variant, layout, key, style } = useQueryRefs({
  kind: 'parking',
  category: '',
  day: '',
  round: '',
  variant: 'both',
  layout: 'pages',
  key: '',
  style: 'sheet',
})
/** E4-02: a parking label as a flat sheet, or a table card folded in half to stand. */
const STYLES = ['sheet', 'tent'] as const
const shownStyle = computed(() => (style.value === 'tent' ? 'tent' : 'sheet'))
const liveHref = computed(
  () => router.resolve({ name: 'live-event', params: { id: props.id } }).href,
)
/** The QR code on a label: the team's row in the live ranking, while the event is public. */
const teamQr = (team: PrintTeam) =>
  data.value && isPublicEvent(data.value.event.status)
    ? liveTeamUrl(liveHref.value, team.category, team.id)
    : ''
const ALL_KINDS: PrintoutKind[] = [
  'parking',
  'workplace',
  'tables',
  'gamesheets',
  'certificates',
  'custom',
  'qr',
]
/** The QR poster only while the event is public (M10-35); game sheets with head to head (M12-17). */
const KINDS = computed(() =>
  ALL_KINDS.filter(
    (k) =>
      (k !== 'qr' || (data.value && isPublicEvent(data.value.event.status))) &&
      (k !== 'gamesheets' || data.value?.categories.some((c) => c.head_to_head)) &&
      // M13-14: certificates with a judged category (printable once its ranking is published).
      (k !== 'certificates' || data.value?.categories.some((c) => c.format === 'judged')),
  ),
)
const router = useRouter()
const rankingUrl = computed(() => liveRankingUrl(liveHref.value))
const VARIANTS: TableVariant[] = ['teams', 'judges', 'both']
const LAYOUTS: TableLayout[] = ['pages', 'single']
/** Table assignments on one page per category instead of one per table. */
const single = computed(() => shownKind.value === 'tables' && layout.value === 'single')
const shownKind = computed<PrintoutKind>(() =>
  KINDS.value.includes(kind.value as PrintoutKind) ? (kind.value as PrintoutKind) : 'parking',
)
const shownVariant = computed<TableVariant>(() =>
  VARIANTS.includes(variant.value as TableVariant) ? (variant.value as TableVariant) : 'both',
)

// A4 without margins while the print center is open; removed on leaving, so other printouts
// (e.g. the ranking report) keep the browser's page settings.
const pageStyle = document.createElement('style')
pageStyle.textContent = '@page { size: A4; margin: 0; }'

onBeforeUnmount(() => pageStyle.remove())

onMounted(async () => {
  document.head.appendChild(pageStyle)
  try {
    data.value = await getPrintData(props.id)
  } catch (e) {
    error.value = toAppError(e)
  } finally {
    loading.value = false
  }
})

const filter = computed(() => ({ category: category.value, day: day.value }))
const teams = computed(() => (data.value ? filterTeams(data.value, filter.value) : []))
const rounds = computed(() =>
  !data.value
    ? []
    : shownKind.value === 'gamesheets'
      ? headToHeadRounds(data.value, filter.value)
      : roundOptions(data.value, filter.value),
)
const shownRound = computed(() => rounds.value.find((r) => r.id === round.value) ?? rounds.value[0])
const tables = computed(() =>
  data.value && shownRound.value ? tablePages(data.value, shownRound.value.id) : [],
)
/** M13-14: the certificates of the published judged rankings. */
const certificates = computed(() =>
  data.value && shownKind.value === 'certificates'
    ? certificatePages(data.value, filter.value)
    : [],
)

/** M12-17: the game sheets of the chosen head-to-head round. */
const gameSheets = computed(() =>
  data.value && shownKind.value === 'gamesheets' && shownRound.value
    ? gameSheetPages(data.value, shownRound.value.id)
    : [],
)
const roundKeys = computed(() => (data.value ? roundKeyOptions(data.value, filter.value) : []))
const shownKey = computed(() =>
  roundKeys.value.includes(key.value) ? key.value : (roundKeys.value[0] ?? ''),
)
const overviews = computed(() =>
  data.value && shownKey.value ? categoryPages(data.value, shownKey.value, filter.value) : [],
)

/** The records of the current printout: one page each. */
const records = computed(() => {
  if (shownKind.value === 'qr') return [{ id: 'qr', label: t('print.kinds.qr') }]
  if (shownKind.value === 'certificates') {
    return certificates.value.map((p) => ({ id: p.team.id, label: p.team.name }))
  }
  if (shownKind.value === 'gamesheets') {
    return gameSheets.value.map((p) => ({
      id: p.game,
      label: t('headToHead.vs', { a: p.teamA.name, b: p.teamB.name }),
    }))
  }
  if (single.value) {
    return overviews.value.map((p) => ({ id: p.round.id, label: categoryLabel(p.category.id) }))
  }
  return shownKind.value === 'tables'
    ? tables.value.map((p) => ({ id: p.table.id, label: p.table.name }))
    : teams.value.map((team) => ({ id: team.id, label: team.name }))
})
/** Records left out of the printout; reset when the printout or the filters change. */
const excluded = ref<string[]>([])
watch(
  [shownKind, category, day, () => shownRound.value?.id, single, shownKey],
  () => (excluded.value = []),
)
const isIncluded = (id: string) => !excluded.value.includes(id)
function toggle(id: string, on: boolean) {
  excluded.value = on ? excluded.value.filter((x) => x !== id) : [...excluded.value, id]
}
const selectedCount = computed(() => records.value.filter((r) => isIncluded(r.id)).length)

const shownTeams = computed(() => teams.value.filter((team) => isIncluded(team.id)))
const shownTables = computed(() => tables.value.filter((p) => isIncluded(p.table.id)))
const shownOverviews = computed(() => overviews.value.filter((p) => isIncluded(p.round.id)))
const shownGameSheets = computed(() => gameSheets.value.filter((p) => isIncluded(p.game)))
const shownCertificates = computed(() => certificates.value.filter((p) => isIncluded(p.team.id)))

const categoryLabel = (id: string) => {
  const c = data.value ? categoryOf(data.value, id) : undefined
  return c ? `${c.name} (${c.code})` : ''
}

function print() {
  window.print()
}

// --- Custom template ---------------------------------------------------------------

/** The template the pages use: the event's own, else the default one. */
const template = computed(() => data.value?.template || defaultTemplate)
const teamPage = (team: PrintTeam) =>
  data.value ? pageDocument(fillTemplate(template.value, templateValues(data.value, team))) : ''

function download(content: string) {
  const blob = new Blob([content], { type: 'text/html;charset=utf-8' })
  downloadBlob(templateFilename(data.value?.event.name ?? ''), blob)
}

const fileInput = ref<HTMLInputElement | null>(null)
const templateError = ref<AppError | null>(null)

const saveTemplate = useSubmit(
  async (content: string) => {
    const result = await savePrintTemplate(props.id, content)
    if (data.value) data.value.template = result.template
  },
  { success: () => t('print.template.saved') },
)

async function onTemplateFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  templateError.value = null
  if (!file) return
  const content = await file.text()
  if (!content.trim() || content.length > MAX_TEMPLATE) {
    templateError.value = new AppError(
      'validation',
      t(content.trim() ? 'print.template.tooLarge' : 'print.template.empty'),
    )
    return
  }
  await saveTemplate.run(content)
}

async function removeTemplate() {
  if (
    !(await confirmAction({
      title: t('print.template.removeConfirm'),
      description: t('print.template.removeDescription'),
      confirmLabel: t('print.template.remove'),
      destructive: true,
    }))
  ) {
    return
  }
  await saveTemplate.run('')
}
</script>

<template>
  <div class="print-center">
    <EventFrame :event-id="id" section="print" />
    <div class="flex flex-col gap-4 print:hidden">
      <p class="text-muted-foreground">{{ t('print.description') }}</p>
      <ErrorAlert :error="error" />
      <Skeleton v-if="loading" class="h-32 w-full" />

      <template v-if="data">
        <div class="flex flex-wrap gap-2" role="radiogroup" :aria-label="t('print.kind')">
          <Button
            v-for="k in KINDS"
            :key="k"
            role="radio"
            :aria-checked="shownKind === k"
            :variant="shownKind === k ? 'default' : 'outline'"
            :data-kind="k"
            @click="kind = k"
            >{{ t(`print.kinds.${k}`) }}</Button
          >
        </div>

        <div class="flex flex-wrap items-end gap-3">
          <label v-if="shownKind !== 'qr'" class="flex flex-col gap-1 text-sm font-medium">
            {{ t('print.category') }}
            <NativeSelect v-model="category" data-testid="print-category">
              <NativeSelectOption value="">{{ t('print.all') }}</NativeSelectOption>
              <NativeSelectOption v-for="c in data.categories" :key="c.id" :value="c.id">{{
                `${c.name} (${c.code})`
              }}</NativeSelectOption>
            </NativeSelect>
          </label>
          <label
            v-if="data.days.length && shownKind !== 'qr'"
            class="flex flex-col gap-1 text-sm font-medium"
          >
            {{ t('print.day') }}
            <NativeSelect v-model="day" data-testid="print-day">
              <NativeSelectOption value="">{{ t('print.all') }}</NativeSelectOption>
              <NativeSelectOption v-for="d in data.days" :key="d.id" :value="d.id">{{
                dayLabel(data, d.id)
              }}</NativeSelectOption>
            </NativeSelect>
          </label>
          <label v-if="shownKind === 'parking'" class="flex flex-col gap-1 text-sm font-medium">
            {{ t('print.layout') }}
            <NativeSelect v-model="style" data-testid="print-style">
              <NativeSelectOption v-for="s in STYLES" :key="s" :value="s">{{
                t(`print.parking.styles.${s}`)
              }}</NativeSelectOption>
            </NativeSelect>
          </label>
          <label v-if="shownKind === 'gamesheets'" class="flex flex-col gap-1 text-sm font-medium">
            {{ t('print.round') }}
            <NativeSelect
              :model-value="shownRound?.id ?? ''"
              data-testid="print-round"
              @update:model-value="round = String($event)"
            >
              <NativeSelectOption v-for="r in rounds" :key="r.id" :value="r.id">{{
                `${r.key} · ${r.name} · ${categoryOf(data, r.category)?.code ?? ''}`
              }}</NativeSelectOption>
            </NativeSelect>
          </label>
          <template v-if="shownKind === 'tables'">
            <label class="flex flex-col gap-1 text-sm font-medium">
              {{ t('print.layout') }}
              <NativeSelect v-model="layout" data-testid="print-layout">
                <NativeSelectOption v-for="l in LAYOUTS" :key="l" :value="l">{{
                  t(`print.layouts.${l}`)
                }}</NativeSelectOption>
              </NativeSelect>
            </label>
            <label v-if="single" class="flex flex-col gap-1 text-sm font-medium">
              {{ t('print.round') }}
              <NativeSelect v-model="key" data-testid="print-round-key">
                <NativeSelectOption v-for="k in roundKeys" :key="k" :value="k">{{
                  k
                }}</NativeSelectOption>
              </NativeSelect>
            </label>
            <label v-else class="flex flex-col gap-1 text-sm font-medium">
              {{ t('print.round') }}
              <NativeSelect
                :model-value="shownRound?.id ?? ''"
                data-testid="print-round"
                @update:model-value="round = String($event)"
              >
                <NativeSelectOption v-for="r in rounds" :key="r.id" :value="r.id">{{
                  `${r.key} · ${r.name} · ${categoryOf(data, r.category)?.code ?? ''}`
                }}</NativeSelectOption>
              </NativeSelect>
            </label>
            <label class="flex flex-col gap-1 text-sm font-medium">
              {{ t('print.variant') }}
              <NativeSelect v-model="variant" data-testid="print-variant">
                <NativeSelectOption v-for="v in VARIANTS" :key="v" :value="v">{{
                  t(`print.variants.${v}`)
                }}</NativeSelectOption>
              </NativeSelect>
            </label>
          </template>
          <Button :disabled="!selectedCount" data-testid="print-button" @click="print"
            ><PrinterIcon /> {{ t('print.print', selectedCount) }}</Button
          >
        </div>
        <p class="text-sm text-muted-foreground">{{ t('rankings.report.printHint') }}</p>

        <section
          v-if="shownKind === 'custom'"
          class="flex flex-col gap-3 rounded-lg border p-3"
          data-testid="print-template"
        >
          <p class="text-sm" data-testid="print-template-status">
            {{ data.template ? t('print.template.own') : t('print.template.usingDefault') }}
          </p>
          <div class="flex flex-wrap gap-2">
            <template v-if="data.can_edit_template">
              <input
                ref="fileInput"
                type="file"
                accept=".html,.htm,text/html"
                class="hidden"
                data-testid="print-template-file"
                @change="onTemplateFile"
              />
              <Button
                variant="outline"
                :disabled="saveTemplate.pending.value"
                data-testid="print-template-upload"
                @click="fileInput?.click()"
                ><UploadIcon /> {{ t('print.template.upload') }}</Button
              >
            </template>
            <Button
              v-if="data.template"
              variant="outline"
              data-testid="print-template-download"
              @click="download(data.template)"
              ><DownloadIcon /> {{ t('print.template.download') }}</Button
            >
            <Button
              variant="outline"
              data-testid="print-template-default"
              @click="download(defaultTemplate)"
              ><DownloadIcon /> {{ t('print.template.downloadDefault') }}</Button
            >
            <Button
              v-if="data.template && data.can_edit_template"
              variant="outline"
              :disabled="saveTemplate.pending.value"
              data-testid="print-template-remove"
              @click="removeTemplate"
              ><Trash2Icon /> {{ t('print.template.remove') }}</Button
            >
          </div>
          <ErrorAlert :error="templateError ?? saveTemplate.error.value" />
          <details class="j-details text-sm">
            <summary class="cursor-pointer font-medium">
              {{ t('print.template.placeholders') }}
            </summary>
            <p class="mt-2 text-muted-foreground">{{ t('print.template.help') }}</p>
            <ul class="mt-2 grid gap-1 sm:grid-cols-2">
              <li v-for="p in PLACEHOLDERS" :key="p">
                <code class="rounded bg-muted px-1" v-text="`{{${p}}}`" />
                {{ t(`print.template.values.${placeholderKey(p)}`) }}
              </li>
            </ul>
          </details>
        </section>

        <details
          v-if="shownKind !== 'qr'"
          class="j-details rounded-lg border p-3"
          data-testid="print-selection"
        >
          <summary class="cursor-pointer text-sm font-medium">
            {{ t('print.selection', { selected: selectedCount, total: records.length }) }}
          </summary>
          <div class="mt-2 flex gap-3 text-sm">
            <button
              type="button"
              class="inline-flex items-center underline pointer-coarse:min-h-11"
              @click="excluded = []"
            >
              {{ t('print.selectAll') }}
            </button>
            <button
              type="button"
              class="inline-flex items-center underline pointer-coarse:min-h-11"
              @click="excluded = records.map((r) => r.id)"
            >
              {{ t('print.selectNone') }}
            </button>
          </div>
          <ul class="mt-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            <li v-for="r in records" :key="r.id">
              <label class="flex min-h-9 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  class="size-4 accent-primary"
                  :checked="isIncluded(r.id)"
                  :data-record="r.id"
                  @change="toggle(r.id, ($event.target as HTMLInputElement).checked)"
                />
                {{ r.label }}
              </label>
            </li>
          </ul>
        </details>
        <p
          v-if="!records.length"
          class="rounded-xl border border-dashed p-8 text-center text-muted-foreground"
          data-testid="print-empty"
        >
          {{
            single
              ? t('print.noCategories')
              : shownKind === 'tables'
                ? t('print.noTables')
                : shownKind === 'gamesheets'
                  ? t('print.gameSheet.none')
                  : shownKind === 'certificates'
                    ? t('print.certificate.none')
                    : t('print.noTeams')
          }}
        </p>
      </template>
    </div>

    <!-- The pages: previewed on screen, one A4 sheet each when printed. -->
    <div
      v-if="data"
      class="mt-6 overflow-x-auto print:mt-0 print:overflow-visible"
      data-testid="print-pages"
    >
      <template v-if="shownKind === 'parking'">
        <section
          v-for="team in shownTeams"
          :key="team.id"
          class="print-page print-bleed"
          :class="shownStyle === 'tent' && 'grid grid-rows-2'"
          data-page="parking"
          :data-style="shownStyle"
          :data-record="team.id"
        >
          <!--
            A table card: the top half upside down, so the folded card reads from both sides;
            the two bands meet at the fold.
          -->
          <template v-if="shownStyle === 'tent'">
            <div class="relative rotate-180 overflow-hidden">
              <ParkingLabel
                :team="team"
                :category="categoryOf(data, team.category)"
                :event="data.event.name"
                :qr="teamQr(team)"
                compact
              />
            </div>
            <div class="relative overflow-hidden border-t border-dashed border-gray-400">
              <ParkingLabel
                :team="team"
                :category="categoryOf(data, team.category)"
                :event="data.event.name"
                :qr="teamQr(team)"
                compact
              />
            </div>
          </template>
          <ParkingLabel
            v-else
            :team="team"
            :category="categoryOf(data, team.category)"
            :event="data.event.name"
            :qr="teamQr(team)"
          />
        </section>
      </template>

      <template v-else-if="shownKind === 'certificates'">
        <section
          v-for="page in shownCertificates"
          :key="page.team.id"
          class="print-page"
          data-page="certificate"
          :data-record="page.team.id"
        >
          <CertificatePrint
            :page="page"
            :event="data.event.name"
            :season="data.event.season"
            :category="categoryLabel(page.team.category)"
          />
        </section>
      </template>

      <template v-else-if="shownKind === 'gamesheets'">
        <section
          v-for="page in shownGameSheets"
          :key="page.game"
          class="print-page"
          data-page="gamesheet"
          :data-record="page.game"
        >
          <GameSheetPrint
            :page="page"
            :event="data.event.name"
            :category="categoryLabel(page.round.category)"
          />
        </section>
      </template>

      <template v-else-if="shownKind === 'workplace'">
        <section
          v-for="team in shownTeams"
          :key="team.id"
          class="print-page flex flex-col gap-6"
          data-page="workplace"
          :data-record="team.id"
        >
          <header class="border-b-2 border-black pb-4">
            <p class="text-[12pt] tracking-wide text-gray-600 uppercase">
              {{ data.event.name }} · {{ t('print.workplace.heading') }}
            </p>
            <h2 class="text-[40pt] leading-tight font-bold break-words hyphens-auto">
              {{ team.name }}
            </h2>
            <p class="text-[18pt]">
              {{ categoryLabel(team.category)
              }}<template v-if="team.organization"> · {{ team.organization }}</template>
            </p>
          </header>

          <div data-testid="workplace-tables">
            <h3 class="mb-2 text-[16pt] font-semibold">{{ t('print.workplace.tables') }}</h3>
            <p v-if="!teamTables(data, team).length" class="text-[13pt]">
              {{ t('print.workplace.noTable') }}
            </p>
            <p
              v-for="table in teamTables(data, team)"
              :key="table.id"
              class="text-[14pt]"
              :data-table="table.name"
            >
              <span class="text-[22pt] font-bold">{{ table.name }}</span>
              <template v-if="table.judges.length">
                · {{ t('print.judges') }}:
                {{ table.judges.map((j) => j.name).join(', ') }}</template
              >
            </p>
          </div>

          <div>
            <h3 class="mb-2 text-[16pt] font-semibold">{{ t('print.workplace.schedule') }}</h3>
            <table class="w-full border-collapse text-[12pt]" data-testid="workplace-schedule">
              <thead>
                <tr class="border-b border-black text-left">
                  <th class="py-1 pr-2">{{ t('print.round') }}</th>
                  <th class="py-1 pr-2">{{ t('print.what') }}</th>
                  <th class="py-1 pr-2">{{ t('print.day') }}</th>
                  <th class="py-1 pr-2">{{ t('print.time') }}</th>
                  <th class="py-1 pr-2">{{ t('print.table') }}</th>
                  <th class="py-1">#</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="line in teamSchedule(data, team)"
                  :key="line.key"
                  class="border-b border-gray-300"
                >
                  <td class="py-1 pr-2">{{ line.round }}</td>
                  <td class="py-1 pr-2">{{ line.what }}</td>
                  <td class="py-1 pr-2">{{ line.day || '–' }}</td>
                  <td class="py-1 pr-2 tabular-nums">{{ line.time || '–' }}</td>
                  <td class="py-1 pr-2 font-semibold">{{ line.table }}</td>
                  <td class="py-1 tabular-nums">{{ line.sequence || '' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>

      <template v-else-if="shownKind === 'custom'">
        <!-- The event's template per team, in a sandboxed frame: its scripts never run. -->
        <iframe
          v-for="team in shownTeams"
          :key="team.id"
          class="print-page print-frame block"
          sandbox=""
          :title="team.name"
          :srcdoc="teamPage(team)"
          data-page="custom"
          :data-record="team.id"
        />
      </template>

      <template v-else-if="shownKind === 'qr'">
        <!-- M10-35: poster with the QR code of the public live ranking. -->
        <section
          v-if="isIncluded('qr')"
          class="print-page flex flex-col items-center justify-center gap-10 text-center"
          data-page="qr"
          data-record="qr"
        >
          <p class="text-[20pt] tracking-wide text-gray-600 uppercase">{{ data.event.name }}</p>
          <h2 class="text-[54pt] leading-tight font-bold">{{ t('print.qr.heading') }}</h2>
          <QrCode class="size-[130mm]" :value="rankingUrl" :label="t('live.qr.label')" />
          <p class="text-[20pt]">{{ t('print.qr.scan') }}</p>
          <p class="text-[13pt] break-all text-gray-600">{{ rankingUrl }}</p>
        </section>
      </template>

      <template v-else-if="single">
        <!-- One page per category: every table of the round with its judges and teams. -->
        <section
          v-for="page in shownOverviews"
          :key="page.round.id"
          class="print-page flex flex-col gap-5"
          data-page="category-tables"
          :data-record="page.round.id"
        >
          <header class="border-b-2 border-black pb-3">
            <p class="text-[11pt] tracking-wide text-gray-600 uppercase">
              {{ data.event.name
              }}<template v-if="page.round.day"> · {{ dayLabel(data, page.round.day) }}</template>
            </p>
            <h2 class="text-[26pt] leading-tight font-bold">
              {{ categoryLabel(page.category.id) }}
            </h2>
            <p class="text-[15pt]">
              {{ t('print.tableAssignment') }} · {{ page.round.key }} · {{ page.round.name }}
            </p>
          </header>
          <table class="w-full border-collapse text-[11pt]" data-testid="category-tables">
            <thead>
              <tr class="border-b-2 border-black text-left">
                <th class="w-[22%] py-1.5 pr-3">{{ t('print.table') }}</th>
                <th v-if="shownVariant !== 'teams'" class="w-[28%] py-1.5 pr-3">
                  {{ t('print.judges') }}
                </th>
                <th v-if="shownVariant !== 'judges'" class="py-1.5">{{ t('print.teams') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in page.tables"
                :key="row.table.id"
                class="border-b border-gray-400 align-top break-inside-avoid"
                :data-table="row.table.name"
              >
                <td class="py-1.5 pr-3 text-[14pt] font-bold">{{ row.table.name }}</td>
                <td v-if="shownVariant !== 'teams'" class="py-1.5 pr-3" data-testid="row-judges">
                  <template v-if="row.table.judges.length">
                    <span v-for="judge in row.table.judges" :key="judge.id" class="block">{{
                      judge.name
                    }}</span>
                  </template>
                  <span v-else class="text-gray-500">–</span>
                </td>
                <td v-if="shownVariant !== 'judges'" class="py-1.5" data-testid="row-teams">
                  <ol>
                    <li
                      v-for="team in row.teams"
                      :key="team.game"
                      class="flex gap-2"
                      :data-team="team.name"
                    >
                      <span class="w-6 shrink-0 text-right font-semibold tabular-nums">{{
                        team.sequence
                      }}</span>
                      <span class="min-w-0 break-words"
                        >{{ team.name
                        }}<template v-if="team.attempt > 1">
                          · {{ t('judging.attempt', { attempt: team.attempt }) }}</template
                        ><span v-if="team.organization" class="text-gray-600">
                          · {{ team.organization }}</span
                        ></span
                      >
                    </li>
                  </ol>
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      </template>

      <template v-else>
        <section
          v-for="page in shownTables"
          :key="page.table.id"
          class="print-page flex flex-col gap-6"
          data-page="table"
          :data-record="page.table.id"
        >
          <header class="border-b-2 border-black pb-4">
            <p class="text-[12pt] tracking-wide text-gray-600 uppercase">
              {{ data.event.name }}
              <template v-if="shownRound">
                · {{ shownRound.key }} · {{ shownRound.name }} ·
                {{ categoryLabel(shownRound.category) }}</template
              >
            </p>
            <h2 class="text-[60pt] leading-tight font-bold">{{ page.table.name }}</h2>
            <p v-if="shownRound?.day" class="text-[16pt]">{{ dayLabel(data, shownRound.day) }}</p>
          </header>
          <div v-if="shownVariant !== 'teams'" data-testid="table-judges">
            <h3 class="mb-2 text-[18pt] font-semibold">{{ t('print.judges') }}</h3>
            <p v-if="!page.table.judges.length" class="text-[14pt]">{{ t('print.noJudges') }}</p>
            <ul class="text-[22pt]">
              <li v-for="judge in page.table.judges" :key="judge.id">{{ judge.name }}</li>
            </ul>
          </div>
          <div v-if="shownVariant !== 'judges'" data-testid="table-teams">
            <h3 class="mb-2 text-[18pt] font-semibold">{{ t('print.teams') }}</h3>
            <ol class="flex flex-col gap-1 text-[20pt]">
              <li
                v-for="team in page.teams"
                :key="team.game"
                class="flex gap-4 border-b border-gray-300 py-1"
                :data-team="team.name"
              >
                <span class="w-12 shrink-0 text-right font-bold tabular-nums">{{
                  team.sequence
                }}</span>
                <span class="min-w-0 flex-1 break-words">
                  {{ team.name
                  }}<template v-if="team.attempt > 1">
                    · {{ t('judging.attempt', { attempt: team.attempt }) }}</template
                  >
                  <span v-if="team.organization" class="block text-[13pt] text-gray-600">{{
                    team.organization
                  }}</span>
                </span>
              </li>
            </ol>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<style>
/* One A4 sheet per record (M10-31). */
.print-page {
  box-sizing: border-box;
  width: 210mm;
  height: 297mm;
  padding: 18mm;
  margin: 0 auto 1.5rem;
  overflow: hidden;
  background: white;
  color: black;
  box-shadow: 0 1px 6px rgb(0 0 0 / 0.2);
}

.print-bleed {
  /* E4-02: the category band runs to the edge; the label sets its own margins. */
  padding: 0;
}

.print-frame {
  /* The template sets its own padding. */
  padding: 0;
  border: 0;
}

@media print {
  .print-page {
    /* A hair under A4: sub-pixel rounding would otherwise spill a blank page after the last. */
    height: calc(297mm - 1px);
    margin: 0;
    box-shadow: none;
    break-after: page;
  }
  .print-page:last-child {
    break-after: auto;
  }
}
</style>
