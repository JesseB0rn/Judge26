import { createServer } from 'node:net'

// The addresses of this run's servers. Ports are free ones picked per run, so runs in several
// checkouts (or next to a dev server) never test each other's app or share a database. Set
// JUDGE26_E2E_API_PORT and JUDGE26_E2E_WEB_PORT to use fixed ones.
//
// Kept in the environment: Playwright loads this file again in every worker process.

async function freePort(): Promise<string> {
  const server = createServer()
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  await new Promise((resolve) => server.close(resolve))
  if (!address || typeof address === 'string') throw new Error('No free port')
  return String(address.port)
}

process.env.JUDGE26_E2E_API_PORT ??= await freePort()
process.env.JUDGE26_E2E_WEB_PORT ??= await freePort()

export const API_ADDRESS = `127.0.0.1:${process.env.JUDGE26_E2E_API_PORT}`
export const API_URL = `http://${API_ADDRESS}`
export const WEB_PORT = process.env.JUDGE26_E2E_WEB_PORT
export const WEB_URL = `http://127.0.0.1:${WEB_PORT}`
