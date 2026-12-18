import type { HeadToHeadConfig, Standings } from '@judge26/match-engine'
import { pb } from '@/shared/api/pocketbase'
import type { CategoryRecord, GameStatus, HeadToHeadResult } from '@/shared/types/records'

// Head-to-head endpoints (apps/backend/hooks/head_to_head.pb.js, M12).

/** A head-to-head game with its state, as the standings endpoints list them. */
export interface HeadToHeadGameRow {
  id: string
  round: { id: string; key: string; name: string; knockout?: boolean; tiebreak?: boolean }
  team: string
  opponent: string
  table: string
  sequence: number
  status: GameStatus
  /** Sheet status, or "" without a sheet. */
  sheet: string
  result: HeadToHeadResult | null
}

export interface StandingsPayload {
  config: HeadToHeadConfig
  result: Standings
  games: HeadToHeadGameRow[]
}

/** Live standings and every game of the category (event staff, M12-14). */
export function getStandings(categoryId: string) {
  return pb.send<StandingsPayload>(`/api/categories/${categoryId}/standings`, {})
}

export interface PairingRequest {
  /** M12-18: a knock-out round from the standings (`size`) or a previous round (`from_round`). */
  kind?: 'round_robin' | 'knockout' | 'tiebreak' | 'swiss'
  size?: number
  from_round?: string
  /** M15-08: go on although a team sharing the last place misses the knock-out. */
  accept_tie?: boolean
  seed?: number
  games_per_team?: number
  tables?: string[]
  rest?: number
  dry_run?: boolean
}

export interface PairingPreview {
  dry_run: boolean
  kind?: 'round_robin' | 'knockout' | 'tiebreak' | 'swiss'
  seed: number | null
  games_per_team: number
  rest: number
  tables: { id: string; name: string }[]
  teams: number
  rotations: number
  slots: number
  byes: string[]
  /** M12-21: Swiss pairs that meet again because no other pairing was possible. */
  rematches?: number
  /** M12-21: the team with the Swiss bye, with its name. */
  bye_teams?: { id: string; name: string }[]
  games: {
    team: { id: string; name: string }
    opponent: { id: string; name: string }
    table: { id: string; name: string }
    sequence: number
    rotation: number
  }[]
}

/** Previews or generates a round's round robin (M12-07). */
export function generatePairing(roundId: string, body: PairingRequest) {
  return pb.send<PairingPreview>(`/api/rounds/${roundId}/pairing`, { method: 'POST', body })
}

/** Removes a round's generated games and visits until one is scored (M15-09). */
export function clearPairing(roundId: string) {
  return pb.send<{ removed: number }>(`/api/rounds/${roundId}/pairing`, { method: 'DELETE' })
}

/** Saves the category's head-to-head configuration; null returns to the WRO default. */
export function saveHeadToHeadConfig(categoryId: string, config: HeadToHeadConfig | null) {
  return pb.collection<CategoryRecord>('categories').update(categoryId, { head_to_head: config })
}
