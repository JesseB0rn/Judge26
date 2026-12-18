import { t } from '@/i18n'
import type { Ranking, RankingEntry } from '@judge26/ranking-engine'
import type { Standings } from '@judge26/match-engine'
import type {
  PublicCategory,
  PublicDay,
  PublicEvent,
  PublicGame,
  PublicRanking,
  PublicRound,
  PublishedRanking,
  RankingSource,
} from './types'

// Pure logic of the public pages and TV mode (M6). No Vue, no API.

export interface LiveFilters {
  /** Category id or "" (all). */
  category?: string
  /** Competition day id or "" (all). */
  day?: string
}

/** Local calendar date as YYYY-MM-DD (competition days are calendar dates, not instants). */
export function localDate(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function roundIndex(event: Pick<PublicEvent, 'rounds'>) {
  return new Map(event.rounds.map((r) => [r.id, r]))
}

/** Games matching the category and day filters (a round's day decides a game's day, M6-07). */
export function filterGames(
  event: Pick<PublicEvent, 'games' | 'rounds'>,
  filters: LiveFilters,
): PublicGame[] {
  const rounds = roundIndex(event)
  return event.games.filter((g) => {
    if (filters.category && g.category !== filters.category) return false
    if (filters.day && rounds.get(g.round)?.day !== filters.day) return false
    return true
  })
}

export interface Progress {
  total: number
  done: number
  inReview: number
  /** Not played or still being scored. */
  remaining: number
  /** 0–100, rounded down so 100 % means every game is final. */
  percent: number
}

/** Completed and remaining games (M6-08). Only finalized results count as done. */
export function progressOf(games: Pick<PublicGame, 'state'>[]): Progress {
  const done = games.filter((g) => g.state === 'done').length
  const inReview = games.filter((g) => g.state === 'in_review').length
  const total = games.length
  return {
    total,
    done,
    inReview,
    remaining: total - done - inReview,
    percent: total ? Math.floor((done / total) * 100) : 0,
  }
}

/** One round's part of a progress bar (M10-36). */
export interface RoundSegment {
  round: PublicRound
  category?: PublicEvent['categories'][number]
  progress: Progress
  /** Share of the bar's games, 0–1. */
  share: number
}

/**
 * The bar's games split by round (M10-36): one segment per round, in day and round order, as
 * wide as its share of the games and filled by its own finished games.
 */
export function roundSegments(
  event: Pick<PublicEvent, 'rounds' | 'days' | 'tables' | 'categories'>,
  games: PublicGame[],
): RoundSegment[] {
  const rounds = roundIndex(event)
  const categories = new Map(event.categories.map((c) => [c.id, c]))
  const byRound = new Map<string, PublicGame[]>()
  for (const game of [...games].sort(compareGames(event))) {
    if (!rounds.has(game.round)) continue
    const list = byRound.get(game.round) ?? []
    list.push(game)
    byRound.set(game.round, list)
  }
  return [...byRound].map(([id, list]) => {
    const round = rounds.get(id)!
    return {
      round,
      category: categories.get(round.category),
      progress: progressOf(list),
      share: games.length ? list.length / games.length : 0,
    }
  })
}

/** Progress from the counts of the public ranking endpoint. */
export function progressFromCounts(p: PublicRanking['progress']): Progress {
  return {
    total: p.total,
    done: p.done,
    inReview: p.in_review,
    remaining: p.total - p.done - p.in_review,
    percent: p.total ? Math.floor((p.done / p.total) * 100) : 0,
  }
}

/**
 * The day to show first (M6-07, M6-09): today if it is a competition day; otherwise the first day
 * that still has open games (the competition resumes there); otherwise the last day.
 */
export function currentDay(
  event: Pick<PublicEvent, 'days' | 'games' | 'rounds'>,
  today: string,
): string {
  const days = [...event.days].sort((a, b) => a.date.localeCompare(b.date))
  if (!days.length) return ''
  const todays = days.find((d) => d.date === today)
  if (todays) return todays.id
  const open = days.find((d) => filterGames(event, { day: d.id }).some((g) => g.state !== 'done'))
  return (open ?? days[days.length - 1]!).id
}

export function dayLabel(day: PublicDay | undefined): string {
  if (!day) return t('judging.noDay')
  if (day.label) return day.label
  return day.date
}

/** Playing order: day, round position, category, table, sequence, attempt, team. */
export function compareGames(event: Pick<PublicEvent, 'rounds' | 'days' | 'tables'>) {
  const rounds = roundIndex(event)
  const dayDate = new Map(event.days.map((d) => [d.id, d.date]))
  const tableName = new Map(event.tables.map((t) => [t.id, t.name]))
  return (a: PublicGame, b: PublicGame) => {
    const ra = rounds.get(a.round)
    const rb = rounds.get(b.round)
    return (
      (dayDate.get(ra?.day ?? '') ?? '9999').localeCompare(dayDate.get(rb?.day ?? '') ?? '9999') ||
      (ra?.position ?? 0) - (rb?.position ?? 0) ||
      a.category.localeCompare(b.category) ||
      (tableName.get(a.table) ?? '￿').localeCompare(tableName.get(b.table) ?? '￿') ||
      a.sequence - b.sequence ||
      a.attempt - b.attempt ||
      a.team.name.localeCompare(b.team.name)
    )
  }
}

export interface ScheduleGroup {
  round: PublicRound
  category: PublicCategory | undefined
  day: PublicDay | undefined
  games: PublicGame[]
  progress: Progress
}

/** Games grouped by round in playing order, for the schedule display (M6-04). */
export function scheduleGroups(event: PublicEvent, filters: LiveFilters): ScheduleGroup[] {
  const categories = new Map(event.categories.map((c) => [c.id, c]))
  const days = new Map(event.days.map((d) => [d.id, d]))
  const rounds = roundIndex(event)
  const groups = new Map<string, ScheduleGroup>()
  for (const game of [...filterGames(event, filters)].sort(compareGames(event))) {
    const round = rounds.get(game.round)
    if (!round) continue
    let group = groups.get(round.id)
    if (!group) {
      group = {
        round,
        category: categories.get(round.category),
        day: days.get(round.day),
        games: [],
        progress: progressOf([]),
      }
      groups.set(round.id, group)
    }
    group.games.push(game)
  }
  for (const group of groups.values()) group.progress = progressOf(group.games)
  return [...groups.values()]
}

export interface TableQueue {
  table: { id: string; name: string }
  /** The game at the table now (being scored or the next to play), or null when finished. */
  current: PublicGame | null
  /** The games after it. */
  next: PublicGame[]
  remaining: number
}

/**
 * Now/next per table (M6-04). Games waiting for review are already played, so the table has moved
 * on to the following game.
 */
export function tableQueues(event: PublicEvent, filters: LiveFilters, upcoming = 2): TableQueue[] {
  const games = filterGames(event, filters).sort(compareGames(event))
  return event.tables.map((table) => {
    const queue = games.filter(
      (g) => g.table === table.id && (g.state === 'upcoming' || g.state === 'scoring'),
    )
    return {
      table,
      current: queue[0] ?? null,
      next: queue.slice(1, 1 + upcoming),
      remaining: queue.length,
    }
  })
}

/** Categories with a ranking the public may see. */
export function publishedCategories(categories: PublicCategory[]): PublicCategory[] {
  return categories.filter((c) => c.live || c.official)
}

/** The ranking to show: the requested source if available, else official, else live. */
export function pickRanking(
  ranking: PublicRanking | undefined,
  preferred?: RankingSource,
): { source: RankingSource; ranking: PublishedRanking } | null {
  if (!ranking) return null
  if (preferred === 'live' && ranking.live) return { source: 'live', ranking: ranking.live }
  if (ranking.official) return { source: 'official', ranking: ranking.official }
  if (ranking.live) return { source: 'live', ranking: ranking.live }
  return null
}

/** Results are provisional while games are open or teams miss rounds (M6-02). */
export function isProvisional(ranking: PublicRanking, source: RankingSource): boolean {
  if (source === 'official') return false
  const open = ranking.progress.total - ranking.progress.done
  return open > 0 || !!ranking.live?.result.entries.some((e) => e.provisional)
}

// ---------------------------------------------------------------------------
// TV mode (M6-05)
// ---------------------------------------------------------------------------

export type TvView = 'auto' | 'ranking' | 'tables' | 'timetable' | 'progress'

export type TvSlide =
  | { kind: 'ranking'; category: string; page: number; pages: number }
  | { kind: 'tables' }
  | { kind: 'timetable' }
  | { kind: 'progress' }

/**
 * Base font size of a TV display (D1-06, ANI-05): 3.2 % of the screen height, 24–48 px. Read
 * from across a hall, so all TV text is at least 0.75 of it: ≥ 18 px at 720p, ≈ 26 px at
 * 1080p (HIG typography.md: "People need to be able to read your content at various viewing
 * distances").
 */
export function tvBaseFontPx(height: number): number {
  return Math.min(48, Math.max(24, height * 0.032))
}

/**
 * Ranking rows that fit on a TV screen of this height with the base font of tvBaseFontPx. A row
 * is 2.2 em (1.5 em of text, 0.35 em of padding above and below) plus 6 px of spacing; the
 * header, footer, padding and the table's heading row take the rest.
 */
export function tvRowsPerPage(height: number): number {
  const base = tvBaseFontPx(height)
  const chrome = height * 0.1 + 150 + base * 1.2
  return Math.max(3, Math.floor((height - chrome) / (base * 2.2 + 6)))
}

/**
 * E2-02 (ANI-72 in docs/design-review/polish-review.md): the base font for a ranking page of
 * `rows` rows. A page with fewer rows than fit gets larger type, so the ranking fills the screen
 * instead of its top third; up to 1.5 × the base, so long team names still fit beside the
 * values. Same row model as tvRowsPerPage, solved for the font size.
 */
export function tvRankingFontPx(height: number, rows: number): number {
  const base = tvBaseFontPx(height)
  const n = Math.max(1, rows)
  const fit = (height * 0.9 - 150 - 6 * n) / (1.2 + 2.2 * n)
  return Math.max(base, Math.min(base * 1.5, fit))
}

export function pageCount(items: number, perPage: number): number {
  return Math.max(1, Math.ceil(items / Math.max(1, perPage)))
}

export function pageOf<T>(items: T[], page: number, perPage: number): T[] {
  const size = Math.max(1, perPage)
  return items.slice(page * size, page * size + size)
}

/**
 * The rotation of a TV display: every page of every shown ranking, then the tables, then the
 * progress. A pinned view shows only that kind.
 */
export function tvSlides(options: {
  view: TvView
  /** Categories with a public ranking and their number of ranking rows. */
  rankings: { category: string; rows: number }[]
  rowsPerPage: number
  hasTables: boolean
  /** The shown day has a timetable (placed phases or public blocks, M4-14-26). */
  hasTimetable?: boolean
}): TvSlide[] {
  const slides: TvSlide[] = []
  const show = (kind: TvView) => options.view === 'auto' || options.view === kind
  if (show('ranking')) {
    for (const { category, rows } of options.rankings) {
      const pages = pageCount(rows, options.rowsPerPage)
      for (let page = 0; page < pages; page++)
        slides.push({ kind: 'ranking', category, page, pages })
    }
  }
  if (show('tables') && options.hasTables) slides.push({ kind: 'tables' })
  if (show('timetable') && options.hasTimetable) slides.push({ kind: 'timetable' })
  if (show('progress')) slides.push({ kind: 'progress' })
  return slides
}

export function parseTvView(value: unknown): TvView {
  return value === 'ranking' || value === 'tables' || value === 'timetable' || value === 'progress'
    ? value
    : 'auto'
}

/** Rotation interval in seconds from the URL (5–300, default 15). */
export function parseRotate(value: unknown): number {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return 15
  return Math.min(300, Math.max(5, Math.round(n)))
}

/**
 * The public live ranking address of an event (M10-35), absolute, for the QR code. `href` is the
 * router's address of the live event page.
 */
export function liveRankingUrl(href: string, origin = window.location.origin) {
  const url = new URL(href, origin)
  url.searchParams.set('tab', 'rankings')
  return url.href
}

/** A team's row in its category's live ranking: the parking-label QR code (E4-02, ANI-80). */
export function liveTeamUrl(
  href: string,
  category: string,
  team: string,
  origin = window.location.origin,
) {
  const url = new URL(liveRankingUrl(href, origin))
  url.searchParams.set('category', category)
  url.searchParams.set('team', team)
  return url.href
}

/** The QR code is only shown while the event is public (M10-35). */
export function isPublicEvent(status: string) {
  return status === 'published' || status === 'archived'
}

/** One step of the podium (E2-04): a place and its teams (more than one when shared). */
export interface PodiumStep {
  rank: 1 | 2 | 3
  entries: RankingEntry[]
}

/** The places 1 to 3 of a ranking, as far as they are taken; shared places keep every team. */
export function podiumOf(entries: readonly RankingEntry[]): PodiumStep[] {
  return ([1, 2, 3] as const)
    .map((rank) => ({ rank, entries: entries.filter((e) => e.rank === rank) }))
    .filter((s) => s.entries.length > 0)
}

/**
 * Categories whose official ranking was published since `seen` (E2-04): a new official
 * snapshot, not the first one this screen loaded. Updates `seen`.
 */
export function newlyOfficial(
  seen: Map<string, string | null>,
  rankings: Record<string, PublicRanking>,
): string[] {
  const fresh: string[] = []
  for (const [category, r] of Object.entries(rankings)) {
    const id = r.official?.id ?? null
    if (seen.has(category) && id && seen.get(category) !== id) fresh.push(category)
    seen.set(category, id)
  }
  return fresh
}

/** How long a podium that revealed itself stays before the rotation resumes. */
export const PODIUM_HOLD_MS = 30_000

// ---------------------------------------------------------------------------
// Head-to-head standings (M12-14)
// ---------------------------------------------------------------------------

/**
 * RoboSports standings in the shape of a ranking, for the views shared with runs (TV, podium,
 * share cards): points, violations and the opponents' ball score are its keys.
 */
export function standingsAsRanking(standings: Standings): Ranking {
  // M12-19: tie-break games are a fourth key, shown only once they decided something.
  const tiebreaks = standings.entries.some((e) => e.decidedBy === 'additionalMatches')
  const KEYS = ['points', 'violations', 'opponentBallScore', 'additionalMatches'] as const
  // M15-02: after the knock-out the final placing decides the order and the places.
  const byTeam = new Map(standings.entries.map((e) => [e.team, e]))
  const entries = standings.placing
    ? standings.placing.flatMap((p) => {
        const e = byTeam.get(p.team)
        return e
          ? [{ ...e, rank: p.rank, shared: p.shared, provisional: p.provisional, decidedBy: null }]
          : []
      })
    : standings.entries
  return {
    keys: [
      { label: t('headToHead.standings.keys.points'), field: 'points', order: 'desc' },
      { label: t('headToHead.standings.keys.violations'), field: 'points', order: 'asc' },
      { label: t('headToHead.standings.keys.opponentBallScore'), field: 'points', order: 'desc' },
      ...(tiebreaks
        ? [
            {
              label: t('headToHead.standings.keys.additionalMatches'),
              field: 'points' as const,
              order: 'desc' as const,
            },
          ]
        : []),
    ],
    entries: entries.map((e) => ({
      team: e.team,
      name: e.name,
      rank: e.rank,
      shared: e.shared,
      provisional: e.provisional,
      values: [
        e.points,
        e.violations,
        e.opponentBallScore,
        ...(tiebreaks ? [e.tiebreakWins ?? 0] : []),
      ],
      decidedBy: e.decidedBy === null ? null : KEYS.indexOf(e.decidedBy),
      results: {},
    })),
    issues: standings.issues,
  }
}

/** A public ranking of a head-to-head category, with its standings also shown as a ranking. */
export function withStandings(ranking: PublicRanking): PublicRanking {
  if (ranking.category.format !== 'head_to_head') return ranking
  const asStandings = (r: { result: unknown } | null) =>
    r ? (r.result as unknown as Standings) : null
  const official = asStandings(ranking.official)
  const live = asStandings(ranking.live)
  return {
    ...ranking,
    standings: { official, live },
    official:
      ranking.official && official
        ? { ...ranking.official, result: standingsAsRanking(official) }
        : null,
    live: ranking.live && live ? { ...ranking.live, result: standingsAsRanking(live) } : null,
  }
}

/** Who plays a public game: the team, or both teams of a head-to-head game (M12-08). */
export function gameTeams(game: Pick<PublicGame, 'team' | 'opponent'>): string {
  return game.opponent
    ? t('headToHead.vs', { a: game.team.name, b: game.opponent.name })
    : game.team.name
}

/** M12-15: the live score of a head-to-head game in play, for the field cards; null without one. */
export function liveScore(game: Pick<PublicGame, 'live'>): {
  wins: string
  matches: { n: number; text: string; winner: 'a' | 'b' | null }[]
} | null {
  const live = game.live
  if (!live) return null
  return {
    wins: `${live.wins.a} : ${live.wins.b}`,
    matches: live.matches.flatMap((m, i) =>
      m ? [{ n: i + 1, text: `${m.score.a ?? '–'} : ${m.score.b ?? '–'}`, winner: m.winner }] : [],
    ),
  }
}
