// Payload of GET /api/events/{id}/print (apps/backend/hooks/lib/print.js), M10-31 – M10-34.

export interface PrintPhase {
  phase: 'maintenance' | 'check' | 'scoring'
  /** Day id, or "" while unplaced. */
  day: string
  /** HH:MM, or "" while unplaced. */
  starts_at: string
  duration_minutes: number
}

export interface PrintData {
  event: { id: string; name: string; season: number; venue: string; status: string }
  /** The event's custom print template (HTML/CSS), or "" for none. */
  template: string
  /** Whether the person may upload or remove the template (event managers, admins). */
  can_edit_template: boolean
  days: { id: string; date: string; label: string }[]
  categories: {
    id: string
    name: string
    code: string
    /** M12-17: absent before M12. */
    format?: 'runs' | 'head_to_head' | 'judged'
    /** M13-14: certificates from the published official ranking of a judged category. */
    certificates?: {
      thresholds: { gold: number; silver: number }
      teams: { team: string; rank: number; certificate: 'gold' | 'silver' | 'bronze' }[]
    } | null
    /** M12-17: what a printed game sheet asks for, for head-to-head categories. */
    head_to_head?: {
      matches: number
      balls: { id: string; label: string; value: number }[]
    } | null
  }[]
  rounds: {
    id: string
    category: string
    key: string
    name: string
    position: number
    /** Day of the scoring run, or "". */
    day: string
    phases: PrintPhase[]
  }[]
  /** Active tables in board order. */
  tables: {
    id: string
    name: string
    categories: string[]
    judges: { id: string; name: string }[]
  }[]
  /** Approved teams. */
  teams: {
    id: string
    name: string
    organization: string
    country: string
    category: string
    games: {
      id: string
      round: string
      attempt: number
      table: string
      sequence: number
      /** M12-08: the other team of a head-to-head game, or "" (absent before M12). */
      opponent?: string
      /** M12-08: this is the opponent's copy of a head-to-head game. */
      second?: boolean
    }[]
  }[]
}

export type PrintTeam = PrintData['teams'][number]
export type PrintTable = PrintData['tables'][number]
export type PrintRound = PrintData['rounds'][number]

/** The printouts of the print center (M10-32 – M10-35); custom: the event's own template. */
export type PrintoutKind =
  'parking' | 'workplace' | 'tables' | 'gamesheets' | 'certificates' | 'custom' | 'qr'

/** What a table assignment page lists (M10-34). */
export type TableVariant = 'teams' | 'judges' | 'both'

/** Table assignments: one page per table, or one page per category with all its tables. */
export type TableLayout = 'pages' | 'single'
