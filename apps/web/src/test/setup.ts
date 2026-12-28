import { afterEach, vi } from 'vitest'
import { setLocale } from '@/i18n'

// Tests read English text, whatever the language of this machine.
await setLocale('en')

/**
 * Unit tests never use the network: a request that is not mocked would reach whatever listens on
 * the test port (e.g. a running e2e backend) and make the result depend on its timing. Such a
 * request fails, and so does the test that made it: mock the `api.ts` module it came from.
 */
const requests: string[] = []
vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
  requests.push(input instanceof Request ? input.url : String(input))
  throw new TypeError('Unit tests have no network')
})

afterEach(() => {
  const made = requests.splice(0)
  if (made.length) throw new Error(`Unmocked network requests:\n${made.join('\n')}`)
})
