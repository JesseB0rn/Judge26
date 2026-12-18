import type { RankingConfig } from '@judge26/ranking-engine'
import { deliberationKeys } from '@/modules/judged/lib'
import type { CategoryRecord, GameRecord, RoundRecord, TableRecord } from '@/shared/types/records'

/**
 * The games of an event as a tree (M14): category → round → table → game. Pure helpers of the
 * games panel, which assigns judges at each of these levels.
 */
export interface TreeTable {
  /** Table id, or '' for games without a table. */
  id: string
  table: TableRecord | undefined
  games: GameRecord[]
}
export interface TreeRound {
  round: RoundRecord
  tables: TreeTable[]
  games: GameRecord[]
}
export interface TreeCategory {
  category: CategoryRecord
  rounds: TreeRound[]
  games: GameRecord[]
}

export const formatOf = (category: CategoryRecord) => category.format || 'runs'

/** M15-09: the deliberation of a judged category: it takes corrections, no visits. */
export const isDeliberation = (category: CategoryRecord, round: RoundRecord) =>
  formatOf(category) === 'judged' &&
  deliberationKeys(category.ranking as RankingConfig | null).includes(round.key)

/** Every category and round is listed, so one without games can offer to create them. */
export function buildTree(
  categories: CategoryRecord[],
  rounds: RoundRecord[],
  tables: TableRecord[],
  games: GameRecord[],
): TreeCategory[] {
  const tableById = new Map(tables.map((x) => [x.id, x]))
  const position = (id: string) => tableById.get(id)?.position ?? Number.MAX_SAFE_INTEGER
  const name = (id: string) => tableById.get(id)?.name ?? ''
  return [...categories]
    .sort((a, b) => a.code.localeCompare(b.code) || a.name.localeCompare(b.name))
    .map((category) => {
      const own = rounds
        .filter((r) => r.category === category.id)
        .sort((a, b) => a.position - b.position || a.key.localeCompare(b.key))
        .map((round) => {
          const ofRound = games.filter((g) => g.round === round.id)
          const ids = [...new Set(ofRound.map((g) => g.table))].sort(
            (a, b) =>
              Number(!a) - Number(!b) ||
              position(a) - position(b) ||
              name(a).localeCompare(name(b), undefined, { numeric: true }),
          )
          return {
            round,
            games: ofRound,
            tables: ids.map((id) => ({
              id,
              table: tableById.get(id),
              games: ofRound
                .filter((g) => g.table === id)
                .sort(
                  (a, b) =>
                    a.sequence - b.sequence ||
                    (a.expand?.team?.name ?? '').localeCompare(b.expand?.team?.name ?? ''),
                ),
            })),
          }
        })
      return { category, rounds: own, games: own.flatMap((r) => r.games) }
    })
}

/** The tree with only the games that match; branches without any are left out. */
export function filterTree(
  tree: TreeCategory[],
  matches: (game: GameRecord) => boolean,
): TreeCategory[] {
  return tree
    .map((c) => {
      const rounds = c.rounds
        .map((r) => {
          const tables = r.tables
            .map((x) => ({ ...x, games: x.games.filter(matches) }))
            .filter((x) => x.games.length)
          return { ...r, tables, games: r.games.filter(matches) }
        })
        .filter((r) => r.games.length)
      return { ...c, rounds, games: c.games.filter(matches) }
    })
    .filter((c) => c.games.length)
}

/** Who judges a game: the judges of its table, then the judges assigned to the game itself. */
export interface GameJudges {
  table: string[]
  own: string[]
}

export function judgesOf(game: GameRecord, tables: Map<string, TableRecord>): GameJudges {
  const table = tables.get(game.table)?.judges ?? []
  return { table, own: (game.judges ?? []).filter((id) => !table.includes(id)) }
}

/** What the judge menu shows for one judge and the games it acts on. */
export interface JudgeChoice {
  id: string
  name: string
  /** Judges all, some or none of these games. */
  state: 'all' | 'some' | 'none'
  /** Judges all of them through their tables, which cannot be changed per game. */
  viaTable: boolean
  /** Games of the event this judge has. */
  load: number
  /** Already judges at another table during one of these games. */
  busy: boolean
}

export function judgeChoices(
  judges: { id: string; name: string }[],
  games: GameRecord[],
  all: GameRecord[],
  tables: Map<string, TableRecord>,
): JudgeChoice[] {
  const of = new Map(all.map((g) => [g.id, judgesOf(g, tables)]))
  const has = (game: GameRecord, id: string) => {
    const j = of.get(game.id) ?? judgesOf(game, tables)
    return j.table.includes(id) || j.own.includes(id)
  }
  return judges.map(({ id, name }) => {
    const count = games.filter((g) => has(g, id)).length
    const others = all.filter((g) => g.table && has(g, id))
    return {
      id,
      name,
      state: !count ? 'none' : count === games.length ? 'all' : 'some',
      viaTable: games.length > 0 && games.every((g) => judgesOf(g, tables).table.includes(id)),
      load: all.filter((g) => has(g, id)).length,
      busy: games.some((g) =>
        others.some(
          (o) => o.round === g.round && o.sequence === g.sequence && o.table !== g.table && g.table,
        ),
      ),
    }
  })
}
