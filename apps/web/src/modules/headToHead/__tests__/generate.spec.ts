import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { buttonByText, click, makeRound } from '@/test/utils'
import { ClientResponseError } from 'pocketbase'
import { createTable } from '@/modules/board/api'
import * as api from '../api'
import GenerateGamesDialog from '../components/GenerateGamesDialog.vue'

vi.mock('../api')
vi.mock('@/modules/board/api', () => ({ createTable: vi.fn<() => Promise<void>>(async () => {}) }))
const mocked = vi.mocked(api)

const preview = (overrides: Partial<api.PairingPreview> = {}): api.PairingPreview => ({
  dry_run: true,
  kind: 'swiss',
  seed: 5,
  games_per_team: 1,
  rest: 0,
  tables: [{ id: 't1', name: 'Field 1' }],
  teams: 5,
  rotations: 1,
  slots: 2,
  byes: ['e'],
  bye_teams: [{ id: 'e', name: 'Echo' }],
  rematches: 1,
  games: [
    {
      team: { id: 'a', name: 'Alpha' },
      opponent: { id: 'b', name: 'Bravo' },
      table: { id: 't1', name: 'Field 1' },
      sequence: 1,
      rotation: 1,
    },
  ],
  ...overrides,
})

describe('GenerateGamesDialog (M12-19, M12-21)', () => {
  beforeEach(() => vi.resetAllMocks())
  afterEach(() => document.body.replaceChildren())

  const open = async () => {
    const wrapper = mount(GenerateGamesDialog, {
      props: {
        eventId: 'event1',
        round: makeRound('R2', 2),
        teamCount: 5,
        hasGames: false,
        rounds: [],
        open: false,
      },
      attachTo: document.body,
    })
    await wrapper.setProps({ open: true })
    await flushPromises()
    return wrapper
  }
  const choose = async (kind: string) => {
    const select = document.querySelector<HTMLSelectElement>('[data-testid=pairing-kind]')!
    select.value = kind
    select.dispatchEvent(new Event('change'))
    await flushPromises()
  }

  it('previews a Swiss round with its bye and rematches', async () => {
    mocked.generatePairing.mockResolvedValue(preview())
    await open()
    await choose('swiss')
    expect(document.querySelector('[data-testid=swiss-options]')).not.toBeNull()
    await click(buttonByText('Preview'))
    expect(mocked.generatePairing).toHaveBeenCalledWith('round-R2', {
      kind: 'swiss',
      // Drawn by the plan shown on opening.
      seed: 5,
      dry_run: true,
    })
    const notes = document.querySelector('[data-testid=swiss-notes]')!.textContent
    expect(notes).toContain('Bye: Echo.')
    expect(notes).toContain('1 pair meets again')
  })

  it('asks for tie-break games without further options', async () => {
    mocked.generatePairing.mockResolvedValue(preview({ kind: 'tiebreak', byes: [], bye_teams: [] }))
    await open()
    await choose('tiebreak')
    expect(document.querySelector('[data-testid=tiebreak-hint]')).not.toBeNull()
    await click(buttonByText('Preview'))
    expect(mocked.generatePairing).toHaveBeenCalledWith('round-R2', {
      kind: 'tiebreak',
      dry_run: true,
    })
  })

  const mountOpen = async () => {
    const wrapper = mount(GenerateGamesDialog, {
      props: {
        eventId: 'event1',
        round: makeRound('R1'),
        teamCount: 5,
        hasGames: false,
        rounds: [],
        open: true,
      },
      attachTo: document.body,
      global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    })
    await flushPromises()
    return wrapper
  }
  const refuse = (data: Record<string, unknown>) =>
    new ClientResponseError({
      status: 400,
      response: { message: 'Something went wrong while processing your request.', data },
    })
  const problem = () => document.querySelector('[data-testid=generation-problem]')

  it('M15-08: a tie at the cut-off is accepted on purpose', async () => {
    mocked.generatePairing.mockRejectedValueOnce(
      refuse({
        _error: {
          code: 'cutoff_tie',
          message: 'tie',
          params: { teams: 'Alpha, Bravo', rank: 2, size: 2 },
        },
      }),
    )
    await mountOpen()
    expect(problem()!.textContent).toContain('Add a tie-break round')
    mocked.generatePairing.mockResolvedValue(preview({ kind: 'knockout', byes: [], bye_teams: [] }))
    await click(document.querySelector<HTMLElement>('[data-testid=accept-tie]')!)
    expect(mocked.generatePairing).toHaveBeenCalledTimes(2)
    expect(document.querySelector('[data-testid=accept-tie]')).toBeNull()
  })

  it('M14: shows the plan when it opens, filled in, and creates it with one click', async () => {
    mocked.generatePairing.mockResolvedValue(preview({ kind: 'round_robin' }))
    await mountOpen()
    expect(mocked.generatePairing).toHaveBeenCalledWith('round-R1', {
      games_per_team: 4,
      rest: 1,
      dry_run: true,
    })
    expect(document.querySelector('[data-testid=pairing-preview]')).not.toBeNull()
    expect(document.querySelector('[data-testid=pairing-preview]')!.textContent).toContain(
      'on Field 1.',
    )
    await click(buttonByText('Create 1 games'))
    expect(mocked.generatePairing).toHaveBeenLastCalledWith('round-R1', {
      games_per_team: 4,
      rest: 1,
      seed: 5,
    })
  })

  it('M14: without a table, adds one on the spot and plans again', async () => {
    mocked.generatePairing.mockRejectedValueOnce(
      refuse({ _error: { code: 'no_tables', message: 'No table.' } }),
    )
    mocked.generatePairing.mockResolvedValue(preview({ kind: 'round_robin' }))
    const wrapper = await mountOpen()
    expect(problem()!.textContent).toContain('no active table')
    await click(buttonByText('Add a table'))
    await flushPromises()
    expect(createTable).toHaveBeenCalledWith('event1', 'cat1')
    expect(wrapper.emitted('generated')).toHaveLength(1)
    expect(problem()).toBeNull()
    expect(document.querySelector('[data-testid=pairing-preview]')).not.toBeNull()
  })

  it('M14: names the numbers behind a refusal and links to where it is solved', async () => {
    mocked.generatePairing.mockRejectedValue(
      refuse({
        _error: { code: 'too_few_teams', message: 'x', params: { approved: 1, waiting: 3 } },
      }),
    )
    await mountOpen()
    expect(problem()!.textContent).toContain('1 approved and 3 not approved')
    expect(problem()!.querySelector('[data-testid=fix-link]')!.textContent).toBe('Open the teams')
  })

  it('M14: never hides the reason of an unexpected error', async () => {
    mocked.generatePairing.mockRejectedValue(
      refuse({ team: { code: 'validation_not_unique', message: 'Value must be unique.' } }),
    )
    await mountOpen()
    expect(problem()!.textContent).toContain('This value is already in use.')
    expect(problem()!.querySelector('[data-testid=fix-retry]')).not.toBeNull()
  })
})
