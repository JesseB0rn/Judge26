import { t } from '@/i18n'
import type { PlacingEntry, Standings } from '@judge26/match-engine'
import type { ExportTable } from '@/shared/export/table'
import type { HeadToHeadGameRow } from './api'
import { reachedLabel } from './placing'

// Standings and game exports of a head-to-head category (M12-17), in CSV and Excel.

export function standingsTable(standings: Standings): ExportTable {
  return {
    name: t('headToHead.standings.title'),
    columns: [
      { header: t('headToHead.standings.rank'), type: 'number' },
      { header: t('headToHead.standings.team') },
      { header: t('headToHead.standings.played'), type: 'number' },
      { header: t('headToHead.export.won'), type: 'number' },
      { header: t('headToHead.export.tied'), type: 'number' },
      { header: t('headToHead.export.lost'), type: 'number' },
      { header: t('headToHead.standings.keys.points'), type: 'number' },
      { header: t('headToHead.standings.keys.violations'), type: 'number' },
      { header: t('headToHead.standings.keys.opponentBallScore'), type: 'number' },
      { header: t('headToHead.export.ballScore'), type: 'number' },
      { header: t('headToHead.standings.provisional') },
    ],
    rows: standings.entries.map((e) => [
      e.rank,
      e.name,
      e.played,
      e.won,
      e.tied,
      e.lost,
      e.points,
      e.violations,
      e.opponentBallScore,
      e.ballScore,
      e.provisional ? t('common.yes') : '',
    ]),
  }
}

/** M15-02: the final placing after the knock-out. */
export function placingTable(placing: readonly PlacingEntry[]): ExportTable {
  return {
    name: t('headToHead.placing.title'),
    columns: [
      { header: t('headToHead.standings.rank'), type: 'number' },
      { header: t('headToHead.standings.team') },
      { header: t('headToHead.placing.reached') },
      { header: t('headToHead.standings.provisional') },
    ],
    rows: placing.map((p) => [
      p.rank,
      p.name,
      reachedLabel(p),
      p.provisional ? t('common.yes') : '',
    ]),
  }
}

export function gamesTable(
  games: HeadToHeadGameRow[],
  names: Map<string, string>,
  tables: Map<string, string>,
): ExportTable {
  return {
    name: t('headToHead.games.title'),
    columns: [
      { header: t('headToHead.export.round') },
      { header: t('headToHead.games.slot'), type: 'number' },
      { header: t('headToHead.games.table') },
      { header: t('headToHead.export.teamA') },
      { header: t('headToHead.export.teamB') },
      { header: t('headToHead.export.pointsA'), type: 'number' },
      { header: t('headToHead.export.pointsB'), type: 'number' },
      { header: t('headToHead.export.matchesWonA'), type: 'number' },
      { header: t('headToHead.export.matchesWonB'), type: 'number' },
      { header: t('headToHead.export.violationsA'), type: 'number' },
      { header: t('headToHead.export.violationsB'), type: 'number' },
    ],
    rows: games.map((g) => [
      g.round.name,
      g.sequence,
      tables.get(g.table) ?? '',
      names.get(g.team) ?? '',
      names.get(g.opponent) ?? '',
      g.result?.points.a ?? null,
      g.result?.points.b ?? null,
      g.result?.wins.a ?? null,
      g.result?.wins.b ?? null,
      g.result?.violations.a ?? null,
      g.result?.violations.b ?? null,
    ]),
  }
}
