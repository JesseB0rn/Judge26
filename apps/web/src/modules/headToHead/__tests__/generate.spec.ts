import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { buttonByText, click, makeRound } from '@/test/utils'
import * as api from '../api'
import GenerateGamesDialog from '../components/GenerateGamesDialog.vue'

vi.mock('../api')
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
      props: { round: makeRound('R2', 2), teamCount: 5, hasGames: false, rounds: [], open: false },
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
})
