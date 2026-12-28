import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { buttonByText, click, makeCategory, makeTeam, mountView } from '@/test/utils'
import * as documents from '../documents'
import DocumentImportDialog from '../components/DocumentImportDialog.vue'
import {
  fileProblem,
  guessPurpose,
  importTitle,
  isAttached,
  isSystemFile,
  matchTeam,
} from '../import/documents'

vi.mock('../documents', async (original) => ({
  ...(await original<typeof documents>()),
  uploadTeamDocument: vi.fn<typeof documents.uploadTeamDocument>(),
}))
const upload = vi.mocked(documents.uploadTeamDocument)

const categories = [
  makeCategory(),
  makeCategory({ id: 'cat2', code: 'RM-S' }),
  makeCategory({ id: 'fi', code: 'FI-J', format: 'judged' }),
]
const team = (id: string, name: string, category = 'cat1') => makeTeam({ id, name, category })
const teams = [
  team('rangers', 'Robo Rangers'),
  team('rangers2', 'Robo Rangers 2'),
  team('zurich', 'Zürich Bots'),
  team('t1', 'Team 1'),
  team('t10', 'Team 10'),
  team('twinJ', 'Twins'),
  team('twinS', 'Twins', 'cat2'),
  team('green', 'Green Future', 'fi'),
]
const match = (path: string) => matchTeam(path, teams, categories)?.id

describe('M1-14: matching files to teams', () => {
  it('uses the nearest folder naming a team, then the file name', () => {
    expect(match('Final/Robo Rangers/consent.pdf')).toBe('rangers')
    expect(match('Final/Robo Rangers/Photos/robot.png')).toBe('rangers')
    expect(match('robo_rangers-consent.pdf')).toBe('rangers')
    expect(match('RoboRangers consent.pdf')).toBe('rangers')
    expect(match('Robo Rangers/for Team 1.pdf')).toBe('rangers')
  })

  it('does not take a team for another whose name starts the same', () => {
    expect(match('Robo Rangers 2/a.pdf')).toBe('rangers2')
    expect(match('Team 10.pdf')).toBe('t10')
    expect(match('Team 1.pdf')).toBe('t1')
    expect(match('Team 11.pdf')).toBeUndefined()
  })

  it('reads umlauts in every spelling, also decomposed as on macOS', () => {
    for (const name of [
      'Zürich Bots',
      'Zurich Bots',
      'Zuerich-Bots',
      'Zürich Bots'.normalize('NFD'),
    ])
      expect(match(`${name}/a.pdf`)).toBe('zurich')
  })

  it('leaves unknown and ambiguous files open; a category code decides between namesakes', () => {
    expect(match('misc/readme.pdf')).toBeUndefined()
    expect(match('Twins/a.pdf')).toBeUndefined()
    expect(match('RM-S/Twins/a.pdf')).toBe('twinS')
    expect(match('Twins RM-J.pdf')).toBe('twinJ')
    expect(match('Team 1 and Team 10.pdf')).toBeUndefined()
  })

  it('checks type and size per kind and guesses report and video of judged teams only', () => {
    expect(guessPurpose('Green Future report.pdf', true)).toBe('report')
    expect(guessPurpose('clip.MP4', true)).toBe('video')
    expect(guessPurpose('consent.pdf', true)).toBe('other')
    expect(guessPurpose('report.pdf', false)).toBe('other')
    const mb = 1024 * 1024
    expect(fileProblem({ name: 'a.exe', size: 1 }, 'other')).toBe('type')
    expect(fileProblem({ name: 'README', size: 1 }, 'other')).toBe('type')
    expect(fileProblem({ name: 'a.pdf', size: 21 * mb }, 'other')).toBe('size')
    expect(fileProblem({ name: 'a.PDF', size: 20 * mb }, 'other')).toBeUndefined()
  })

  it('recognizes system files and documents a team already has', () => {
    expect(['a/.DS_Store', 'Thumbs.db', 'a/~$x.docx'].every(isSystemFile)).toBe(true)
    expect(isSystemFile('a/x.docx')).toBe(false)
    const existing = [{ team: 't1', title: 'Consent form', file: 'consent_form_x1.pdf' }]
    expect(isAttached(existing, 't1', 'consent_form.pdf')).toBe(true)
    expect(isAttached(existing, 't1', 'consent_form.docx')).toBe(false)
    expect(isAttached(existing, 't10', 'consent_form.pdf')).toBe(false)
    expect(importTitle('___.pdf')).toBe('___.pdf')
  })
})

describe('M1-14: DocumentImportDialog', () => {
  beforeEach(() => vi.resetAllMocks())
  afterEach(() => document.body.replaceChildren())

  function file(path: string) {
    const f = new File(['x'], path.split('/').pop()!)
    Object.defineProperty(f, 'webkitRelativePath', { value: path })
    return f
  }

  async function open(paths: string[], existing: documents.EventTeamDocument[] = []) {
    const { wrapper } = await mountView(DocumentImportDialog, {
      props: { open: false, categories, teams, existing },
    })
    await wrapper.setProps({ open: true })
    await flushPromises()
    const files = paths.map(file)
    const input = document.querySelector<HTMLInputElement>('[data-testid=document-import-folder]')!
    Object.defineProperty(input, 'files', { value: files, configurable: true })
    input.dispatchEvent(new Event('change'))
    await flushPromises()
    return { dialog: wrapper, files }
  }
  const row = (path: string) => document.querySelector<HTMLElement>(`[data-file="${path}"]`)!
  async function choose(path: string, value: string) {
    const select = row(path).querySelector('select')!
    select.value = value
    select.dispatchEvent(new Event('change'))
    await flushPromises()
  }

  it('uploads matched and manually assigned files, and leaves the rest out', async () => {
    upload.mockResolvedValue({} as never)
    const { dialog, files } = await open([
      'Robo Rangers/consent.pdf',
      'Green Future/report.pdf',
      'plan.pdf',
      'x.pdf',
      'a/.DS_Store',
    ])
    expect(document.querySelectorAll('[data-file]')).toHaveLength(4)
    expect(document.querySelector('[data-testid=document-import-summary]')!.textContent).toContain(
      '2 of 4 file(s) ready, 2 without a team',
    )
    await choose('plan.pdf', 't1')
    await click(buttonByText('Import 3 documents'))
    expect(upload.mock.calls).toEqual([
      ['rangers', 'consent', files[0], 'other'],
      ['green', 'report', files[1], 'report'],
      ['t1', 'plan', files[2], 'other'],
    ])
    // The browser's own File, not a reactive proxy, which FormData refuses.
    expect(upload.mock.calls[0]![2]).toBe(files[0])
    expect(dialog.emitted('imported')).toEqual([[3]])
    expect(dialog.emitted('update:open')).toEqual([[false]])
  })

  it('leaves out attached documents unless selected, and refuses wrong types', async () => {
    await open(
      ['Team 1/consent.pdf', 'Team 1/tool.exe', 'Team 1/clip.mp4'],
      [{ id: 'd', team: 't1', title: 'consent', file: 'consent_1.pdf' }],
    )
    expect(row('Team 1/consent.pdf').textContent).toContain('already has this document')
    for (const path of ['Team 1/tool.exe', 'Team 1/clip.mp4'])
      expect(row(path).textContent).toContain('file type is not allowed')
    expect(buttonByText('Import no documents').disabled).toBe(true)
    await click(row('Team 1/consent.pdf').querySelector<HTMLElement>('[type=checkbox]')!)
    expect(buttonByText('Import one document').disabled).toBe(false)
  })

  it('keeps failed files for another try, without uploading the others twice', async () => {
    upload.mockResolvedValueOnce({} as never).mockRejectedValueOnce(new Error('offline'))
    const { dialog } = await open(['Team 1/a.pdf', 'Team 1/b.pdf'])
    await click(buttonByText('Import 2 documents'))
    expect(dialog.emitted('imported')).toEqual([[1]])
    expect(dialog.emitted('update:open')).toBeUndefined()
    expect(row('Team 1/b.pdf').querySelector('[data-testid=document-import-problem]')).toBeTruthy()
    upload.mockResolvedValueOnce({} as never)
    await click(buttonByText('Import one document'))
    expect(upload.mock.calls.map((c) => c[1])).toEqual(['a', 'b', 'b'])
    expect(dialog.emitted('update:open')).toEqual([[false]])
  })

  it('stops after the file being uploaded', async () => {
    let finish!: () => void
    upload.mockImplementationOnce(() => new Promise((r) => (finish = () => r({} as never))))
    const { dialog } = await open(['Team 1/a.pdf', 'Team 1/b.pdf'])
    await click(buttonByText('Import 2 documents'))
    await click(buttonByText('Stop'))
    finish()
    await flushPromises()
    expect(upload).toHaveBeenCalledTimes(1)
    expect(dialog.emitted('imported')).toEqual([[1]])
    expect(buttonByText('Import one document').disabled).toBe(false)
  })
})
