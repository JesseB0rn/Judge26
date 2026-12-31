import base from '../playwright.config'

// Records every interaction as an image series (docs/design-review/motion-review.md):
//   STRIPS_OUT=<dir> pnpm --filter @judge26/e2e motion-strips
export default {
  ...base,
  testDir: '.',
  globalSetup: '../support/backend.ts',
  testMatch: '**/*.strips.ts',
  // Every frame carries the time it was really taken at, so a few at once stay truthful.
  workers: 4,
  timeout: 60_000,
  projects: (['no-preference', 'reduce'] as const).map((reducedMotion) => ({
    name: reducedMotion,
    use: { ...base.projects![0]!.use, actionTimeout: 5_000, contextOptions: { reducedMotion } },
  })),
}
