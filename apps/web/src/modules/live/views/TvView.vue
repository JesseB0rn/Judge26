<script setup lang="ts">
import { formatTime } from '@/shared/format'
import { t } from '@/i18n'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { MaximizeIcon } from '@lucide/vue'
import { getPublicEvent, getPublicRanking } from '../api'
import {
  currentDay,
  dayLabel,
  filterGames,
  localDate,
  pickRanking,
  progressOf,
  publishedCategories,
  roundSegments,
  liveRankingUrl,
  isPublicEvent,
  type RoundSegment,
  isProvisional,
  parseRotate,
  parseTvView,
  tableQueues,
  tvBaseFontPx,
  tvRankingFontPx,
  pageOf,
  tvRowsPerPage,
  tvSlides,
  newlyOfficial,
  PODIUM_HOLD_MS,
  gameTeams,
  liveScore,
} from '../lib'
import type { PublicRanking, RankingSource } from '../types'
import { useLiveResource } from '../useLiveResource'
import { useLiveUpdates } from '../useLiveUpdates'
import LiveIndicator from '../components/LiveIndicator.vue'
import TvRanking from '../components/TvRanking.vue'
import TvPodium from '../components/TvPodium.vue'
import QrCode from '@/shared/components/QrCode.vue'
import PlannerBoard from '@/modules/planner/components/PlannerBoard.vue'
import { axisRange, gridColumns, isPlaced, placedRanges } from '@/modules/planner/lib'

/**
 * TV mode (M6-05): a full-screen display without any navigation or administration controls
 * (M6-T07). Rotates through the published rankings (page by page), the tables and the progress.
 *
 * URL options: `view` (auto | ranking | tables | timetable | progress), `category` (comma-separated ids),
 * `day`, `source` (official | live), `rotate` (seconds), `qr=0` (hide the QR code of the live
 * ranking, M10-35), `podium` (a category id: holds its official podium on screen, for the award
 * ceremony; E2-04).
 */
const props = defineProps<{ id: string }>()
const route = useRoute()
const router = useRouter()

const view = computed(() => parseTvView(route.query.view))
const rotate = computed(() => parseRotate(route.query.rotate))
const source = computed(() => route.query.source as RankingSource | undefined)
/** M10-35: the QR code of the live ranking, unless hidden with `qr=0`, while the event is public. */
const showQr = computed(
  () =>
    route.query.qr !== '0' && !!event.data.value && isPublicEvent(event.data.value.event.status),
)
const rankingUrl = computed(() =>
  liveRankingUrl(router.resolve({ name: 'live-event', params: { id: props.id } }).href),
)
const onlyCategories = computed(() =>
  String(route.query.category ?? '')
    .split(',')
    .filter(Boolean),
)

const event = useLiveResource(
  () => `event.${props.id}`,
  () => getPublicEvent(props.id),
)

const shownCategories = computed(() =>
  publishedCategories(event.data.value?.categories ?? []).filter(
    (c) => !onlyCategories.value.length || onlyCategories.value.includes(c.id),
  ),
)
const rankings = useLiveResource(
  () => `tv.${props.id}.${shownCategories.value.map((c) => c.id).join(',')}`,
  async () => {
    const list = await Promise.all(shownCategories.value.map((c) => getPublicRanking(c.id)))
    return Object.fromEntries(list.map((r) => [r.category.id, r])) as Record<string, PublicRanking>
  },
)

async function reload() {
  await event.load()
  await rankings.load()
}

const live = useLiveUpdates(() => props.id, reload, {
  spread: true,
  shownRevision: () => {
    const revisions = [
      event.data.value?.revision,
      ...Object.values(rankings.data.value ?? {}).map((r) => r.revision),
    ].filter((r): r is number => r !== undefined)
    return revisions.length ? Math.min(...revisions) : undefined
  },
})

const day = computed(() => {
  const data = event.data.value
  if (!data) return ''
  const requested = String(route.query.day ?? '')
  return data.days.some((d) => d.id === requested)
    ? requested
    : currentDay(data, localDate(new Date()))
})
const dayInfo = computed(() => event.data.value?.days.find((d) => d.id === day.value))

// Rows per ranking page follow the screen height.
const height = ref(window.innerHeight)
const onResize = () => (height.value = window.innerHeight)
const rowsPerPage = computed(() => tvRowsPerPage(height.value))
const base = computed(() => tvBaseFontPx(height.value))

const slides = computed(() =>
  tvSlides({
    view: view.value,
    rankings: shownCategories.value
      .map((c) => {
        const picked = pickRanking(rankings.data.value?.[c.id], source.value)
        return picked ? { category: c.id, rows: picked.ranking.result.entries.length } : null
      })
      .filter((r): r is { category: string; rows: number } => r !== null),
    rowsPerPage: rowsPerPage.value,
    hasTables: !!event.data.value?.tables.length,
    hasTimetable: timetableDays.value.length > 0 && hasTimetableItems.value,
  }),
)

// Timetable of the shown day only (M4-14-26), scaled to the screen height.
const planner = computed(() => event.data.value?.planner)
const timetableDays = computed(() => planner.value?.days.filter((d) => d.id === day.value) ?? [])
// `category` limits the categories; custom columns are always shown (M4-14-33).
const timetableColumns = computed(() =>
  planner.value
    ? gridColumns(planner.value).filter(
        (c) => c.custom || !onlyCategories.value.length || onlyCategories.value.includes(c.id),
      )
    : [],
)
const hasTimetableItems = computed(() =>
  [...(planner.value?.phases ?? []), ...(planner.value?.blocks ?? [])].some(
    (item) => item.day === day.value && isPlaced(item),
  ),
)
const timetableScale = computed(() => {
  const p = planner.value
  if (!p) return 1
  const days = timetableDays.value
  const axis = axisRange(days, placedRanges({ days, phases: p.phases, blocks: p.blocks }))
  return Math.max(0.6, (height.value - 240) / Math.max(60, axis.end - axis.start))
})
const index = ref(0)
const slide = computed(() => slides.value[index.value % Math.max(1, slides.value.length)])
watch(slides, (list) => {
  if (index.value >= list.length) index.value = 0
})

let timer: ReturnType<typeof setInterval> | undefined
watch(
  rotate,
  (seconds) => {
    if (timer) clearInterval(timer)
    timer = setInterval(() => {
      if (slides.value.length > 1) index.value = (index.value + 1) % slides.value.length
    }, seconds * 1000)
  },
  { immediate: true },
)

const clock = ref(new Date())
const clockTimer = setInterval(() => (clock.value = new Date()), 1000)

const fullscreen = ref(false)
const onFullscreen = () => (fullscreen.value = !!document.fullscreenElement)
function enterFullscreen() {
  void document.documentElement.requestFullscreen?.().catch(() => undefined)
}

onMounted(() => {
  void reload()
  window.addEventListener('resize', onResize)
  document.addEventListener('fullscreenchange', onFullscreen)
})
onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
  clearInterval(clockTimer)
  window.removeEventListener('resize', onResize)
  document.removeEventListener('fullscreenchange', onFullscreen)
})

const slideRanking = computed(() => {
  const s = slide.value
  if (s?.kind !== 'ranking') return null
  const data = rankings.data.value?.[s.category]
  const picked = pickRanking(data, source.value)
  if (!data || !picked) return null
  return {
    data,
    picked,
    category: shownCategories.value.find((c) => c.id === s.category),
    provisional: isProvisional(data, picked.source),
  }
})
// E2-02 (ANI-72): a short ranking page grows to fill the screen.
const rankingBase = computed(() => {
  const s = slide.value
  if (s?.kind !== 'ranking' || !slideRanking.value) return base.value
  const rows = pageOf(slideRanking.value.picked.ranking.result.entries, s.page, rowsPerPage.value)
  return tvRankingFontPx(height.value, rows.length)
})
const pageProvisional = computed(() => {
  const s = slide.value
  if (podium.value || s?.kind !== 'ranking' || !slideRanking.value) return false
  return pageOf(slideRanking.value.picked.ranking.result.entries, s.page, rowsPerPage.value).some(
    (e) => e.provisional,
  )
})
const queues = computed(() =>
  event.data.value ? tableQueues(event.data.value, { day: day.value }, 2) : [],
)
const segmentLabel = (s: RoundSegment) =>
  t('live.progress.segment', {
    round: s.round.name,
    done: s.progress.done,
    total: s.progress.total,
  })
const progressRows = computed(() => {
  const data = event.data.value
  if (!data) return []
  return data.categories
    .filter((c) => !onlyCategories.value.length || onlyCategories.value.includes(c.id))
    .map((c) => {
      const games = filterGames(data, { category: c.id, day: day.value })
      return { category: c, progress: progressOf(games), segments: roundSegments(data, games) }
    })
    .filter((r) => r.progress.total > 0)
})
/**
 * E2-04: the podium. It reveals itself when a category's official ranking is published while
 * the TV runs, for PODIUM_HOLD_MS; `?podium=<category>` holds it for an award ceremony.
 */
const revealed = ref<string>()
const officialSeen = new Map<string, string | null>()
let podiumTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => rankings.data.value,
  (data) => {
    if (!data) return
    const fresh = newlyOfficial(officialSeen, data)
    if (!fresh.length) return
    revealed.value = fresh.at(-1)
    if (podiumTimer) clearTimeout(podiumTimer)
    podiumTimer = setTimeout(() => (revealed.value = undefined), PODIUM_HOLD_MS)
  },
)
onBeforeUnmount(() => podiumTimer && clearTimeout(podiumTimer))
const podium = computed(() => {
  const id = typeof route.query.podium === 'string' ? route.query.podium : revealed.value
  const data = id ? rankings.data.value?.[id] : undefined
  if (!data?.official) return null
  return {
    data,
    ranking: data.official,
    category: shownCategories.value.find((c) => c.id === id),
  }
})

const title = computed(() => {
  if (podium.value) return `${podium.value.category?.name ?? ''} · ${t('live.tv.podium')}`
  const s = slide.value
  if (!s) return ''
  if (s.kind === 'ranking') {
    const name = slideRanking.value?.category?.name ?? ''
    return s.pages > 1 ? `${name} · ${s.page + 1}/${s.pages}` : name
  }
  if (s.kind === 'tables') return `${t('live.schedule.atTables')} · ${dayLabel(dayInfo.value)}`
  if (s.kind === 'timetable') return `${t('live.tabs.timetable')} · ${dayLabel(dayInfo.value)}`
  return `${t('live.progress.title')} · ${dayLabel(dayInfo.value)}`
})
</script>

<template>
  <div
    class="flex h-svh flex-col overflow-hidden bg-slate-950 text-slate-50"
    :style="{ '--tv-base': `${base}px` }"
    :class="{ 'cursor-none': fullscreen }"
    data-testid="tv"
  >
    <header class="flex items-center gap-6 border-b border-slate-800 px-8 py-4">
      <div class="min-w-0 flex-1">
        <p class="truncate text-[clamp(1.125rem,2.4vh,2rem)] text-slate-400">
          {{ event.data.value?.event.name }}
        </p>
        <h1 class="truncate text-[clamp(1.5rem,4vh,3.5rem)] font-bold" data-testid="tv-title">
          {{ title }}
        </h1>
      </div>
      <span
        v-if="podium"
        class="rounded-full bg-emerald-500/20 px-4 py-1 text-[clamp(1.125rem,2.2vh,1.75rem)] font-semibold text-emerald-300"
        data-testid="tv-source"
        >{{ t('live.ranking.official') }}</span
      >
      <span
        v-else-if="slideRanking"
        class="rounded-full px-4 py-1 text-[clamp(1.125rem,2.2vh,1.75rem)] font-semibold"
        :class="
          slideRanking.picked.source === 'official'
            ? 'bg-emerald-500/20 text-emerald-300'
            : 'bg-amber-500/20 text-amber-200'
        "
        data-testid="tv-source"
      >
        {{
          slideRanking.picked.source === 'official'
            ? t('live.ranking.official')
            : slideRanking.provisional
              ? `${t('live.ranking.live')} · ${t('live.provisional')}`
              : t('live.ranking.live')
        }}
      </span>
      <span class="text-[clamp(1.25rem,3.5vh,3rem)] font-semibold tabular-nums">
        {{ formatTime(clock) }}
      </span>
    </header>

    <!-- The QR code is fixed bottom right; content keeps clear of it (D1-06). -->
    <main class="min-h-0 flex-1 px-8 py-6" :class="{ 'pr-[calc(16vh+4rem)]': showQr }">
      <p v-if="!event.data.value && event.error.value" class="text-2xl text-slate-400">
        {{ event.error.value.message }}
      </p>
      <p v-else-if="event.data.value && !slides.length" class="text-3xl text-slate-400">
        {{ t('live.tv.nothingPublished') }}
      </p>

      <TvPodium
        v-else-if="podium"
        :key="podium.ranking.id"
        :ranking="podium.ranking"
        :teams="podium.data.teams"
        :seconds-only="!!event.data.value?.event.time_seconds_only"
      />

      <div
        v-else-if="slide?.kind === 'ranking' && slideRanking"
        :style="{ '--tv-base': `${rankingBase}px` }"
        data-testid="tv-ranking"
      >
        <TvRanking
          :ranking="slideRanking.picked.ranking"
          :teams="slideRanking.data.teams"
          :page="slide.page"
          :per-page="rowsPerPage"
          :seconds-only="!!event.data.value?.event.time_seconds_only"
          :changes-key="`${slide.category}:${slideRanking.picked.source}`"
        />
      </div>

      <div
        v-else-if="slide?.kind === 'timetable' && planner"
        class="dark h-full overflow-hidden text-foreground"
        data-testid="tv-timetable"
      >
        <PlannerBoard
          :data="planner"
          :days="timetableDays"
          :columns="timetableColumns"
          :scale="timetableScale"
          :contained="false"
        />
      </div>

      <div
        v-else-if="slide?.kind === 'tables'"
        class="grid gap-4 text-(length:--tv-base)"
        :style="{
          gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, queues.length))}, minmax(0, 1fr))`,
        }"
      >
        <section
          v-for="q in queues"
          :key="q.table.id"
          class="rounded-xl bg-slate-800/70 p-5"
          data-testid="tv-table"
        >
          <h2 class="text-[0.8em] font-semibold text-slate-400">{{ q.table.name }}</h2>
          <p v-if="q.current" class="mt-2 text-[1.3em] font-bold">{{ gameTeams(q.current) }}</p>
          <!-- M12-15: the game in play, match by match. -->
          <div
            v-if="q.current && liveScore(q.current)"
            class="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1"
            data-testid="tv-live-score"
          >
            <span class="text-[1.6em] font-bold tabular-nums">{{
              liveScore(q.current)!.wins
            }}</span>
            <span
              v-for="m in liveScore(q.current)!.matches"
              :key="m.n"
              class="text-[0.85em] text-slate-300 tabular-nums"
              >{{ t('live.match', { n: m.n, score: m.text }) }}</span
            >
          </div>
          <p v-else class="mt-2 text-slate-500">{{ t('live.tv.doneForToday') }}</p>
          <p v-for="g in q.next" :key="g.id" class="mt-1 text-[0.85em] text-slate-300">
            <span class="text-slate-500">{{ t('live.schedule.next') }}</span> {{ gameTeams(g) }}
          </p>
        </section>
      </div>

      <div
        v-else-if="slide?.kind === 'progress'"
        class="flex flex-col gap-6 text-(length:--tv-base)"
      >
        <div v-for="row in progressRows" :key="row.category.id" data-testid="tv-progress">
          <div class="mb-2 flex justify-between">
            <span class="font-semibold">{{ row.category.name }}</span>
            <span class="text-slate-300 tabular-nums">{{
              t('live.tv.games', { done: row.progress.done, total: row.progress.total })
            }}</span>
          </div>
          <!-- M10-36: one part per round, named with its counts. -->
          <div
            class="flex h-[0.8em] gap-1 overflow-hidden rounded-full"
            role="img"
            :aria-label="row.segments.map(segmentLabel).join(', ')"
          >
            <div
              v-for="s in row.segments"
              :key="s.round.id"
              class="flex h-full overflow-hidden bg-slate-800"
              :style="{ width: `${s.share * 100}%` }"
              data-testid="progress-segment"
            >
              <div
                class="bg-emerald-500"
                :style="{ width: `${(s.progress.done / s.progress.total) * 100}%` }"
              />
              <div
                class="bg-sky-400"
                :style="{ width: `${(s.progress.inReview / s.progress.total) * 100}%` }"
              />
            </div>
          </div>
          <p v-if="row.segments.length > 1" class="mt-1 text-[0.75em] text-slate-400 tabular-nums">
            {{ row.segments.map(segmentLabel).join(' · ') }}
          </p>
        </div>
        <p v-if="!progressRows.length" class="text-slate-400">{{ t('live.tv.noGames') }}</p>
      </div>
    </main>

    <aside
      v-if="showQr"
      class="pointer-events-none fixed right-6 bottom-16 flex flex-col items-center gap-1 rounded-xl bg-white p-2 text-slate-900"
      data-testid="tv-qr"
    >
      <QrCode class="size-[16vh]" :value="rankingUrl" :label="t('live.qr.label')" />
      <span class="text-[clamp(1.125rem,2.2vh,1.5rem)] font-medium">{{
        t('live.qr.caption')
      }}</span>
    </aside>
    <footer class="flex items-center gap-4 border-t border-slate-800 px-8 py-3">
      <LiveIndicator
        large
        :status="live.status.value"
        :stale="event.stale.value || rankings.stale.value"
        :updated-at="event.updatedAt.value"
      />
      <!-- E2-02 (ANI-72): what the * beside a team means, once, instead of a word on every row. -->
      <span
        v-if="pageProvisional"
        class="text-[clamp(1.125rem,2.2vh,1.5rem)] text-slate-400"
        data-testid="tv-provisional-legend"
        >{{ t('live.tv.provisionalLegend') }}</span
      >
      <div class="flex flex-1 justify-center gap-1.5" aria-hidden="true">
        <span
          v-for="(_, i) in slides"
          :key="i"
          class="size-2 rounded-full"
          :class="i === index ? 'bg-slate-200' : 'bg-slate-700'"
        />
      </div>
      <button
        v-if="!fullscreen"
        type="button"
        class="inline-flex items-center gap-2 rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800"
        @click="enterFullscreen"
      >
        <MaximizeIcon class="size-4" /> {{ t('live.tv.fullscreen') }}
      </button>
    </footer>
  </div>
</template>
