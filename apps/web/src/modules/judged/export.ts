import { t } from '@/i18n'
import type { ExportTable } from '@/shared/export/table'
import type { DeliberationPayload } from './api'
import { criteria, rankedTeams } from './lib'

// Exports of a judged category's deliberation (M13-11, M13-14), in CSV and Excel.

/** One row per team: rank, visits, average, corrections, total and certificate. */
export function deliberationTable(data: DeliberationPayload): ExportTable {
  const rows = rankedTeams(data)
  const visits = Math.max(0, ...data.teams.map((x) => x.visits.length))
  return {
    name: t('judged.deliberation.title'),
    columns: [
      { header: t('judged.deliberation.rank'), type: 'number' },
      { header: t('judged.deliberation.team') },
      { header: t('judged.profile.organization') },
      { header: t('judged.profile.country') },
      ...Array.from({ length: visits }, (_, i) => ({
        header: t('judged.words.visit', { n: i + 1 }),
        type: 'number' as const,
      })),
      { header: t('judged.deliberation.average'), type: 'number' },
      { header: t('judged.deliberation.corrections'), type: 'number' },
      { header: t('judged.deliberation.total'), type: 'number' },
      { header: t('judged.deliberation.certificate') },
    ],
    rows: rows.map(({ team, rank, total, certificate }) => [
      rank,
      team.name,
      team.organization,
      team.country,
      ...Array.from({ length: visits }, (_, i) => team.visits[i]?.points ?? null),
      team.average,
      team.correction_total || null,
      total,
      certificate ? t(`judged.certificate.${certificate}`) : '',
    ]),
  }
}

/** One row per visit: group, session, every criterion's grade, points and the comment. */
export function gradesTable(data: DeliberationPayload): ExportTable {
  // M13-15: a mixed category has several sheets; each criterion gets one column (by id).
  const rows = [
    ...new Map(
      Object.values(data.rulesets)
        .flatMap((definition) => criteria(definition))
        .map((r) => [r.id, r]),
    ).values(),
  ]
  return {
    name: t('judged.export.grades'),
    columns: [
      { header: t('judged.deliberation.team') },
      { header: t('judged.words.group') },
      { header: t('judged.words.sessionLabel'), type: 'number' },
      ...rows.map((r) => ({ header: r.label, type: 'number' as const })),
      { header: t('scheduling.export.points'), type: 'number' },
      { header: t('judged.comment.label') },
    ],
    rows: data.teams.flatMap((team) =>
      team.visits.map((v) => [
        team.name,
        v.group.name,
        v.session,
        ...rows.map((r) => {
          const value = v.sheet?.values[r.id]
          return typeof value === 'number' ? value : null
        }),
        v.points,
        v.sheet?.comment ?? '',
      ]),
    ),
  }
}

/** M13-16: each special award with its winner and the nominated teams. */
export function awardsTable(data: DeliberationPayload): ExportTable {
  const name = new Map(data.teams.map((x) => [x.id, x.name]))
  return {
    name: t('judged.awards.title'),
    columns: [
      { header: t('judged.awards.award') },
      { header: t('judged.awards.winner') },
      { header: t('judged.awards.nominations') },
    ],
    rows: (data.awards ?? []).map((a) => [
      a.name,
      a.winner ? (name.get(a.winner.team) ?? '') : '',
      a.nominations.map((n) => `${name.get(n.team) ?? '?'} (${n.count})`).join(', '),
    ]),
  }
}
