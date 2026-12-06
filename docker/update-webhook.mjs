// Update webhook (docs/operations/deployment.md#automatic-updates): receives GitHub's "release"
// and "workflow_run" webhooks and asks the host for an update by writing a request file into
// REQUESTS_DIR. The host (systemd judge26-update.path → scripts/auto-update.sh) does the rest:
// it resolves the latest release itself, waits until its images are published and upgrades.
//
// This service has no access to Docker: a request only says "look for a new release". A forged
// or replayed request can at most make the host check GitHub again.
//
//   UPDATE_WEBHOOK_SECRET   the webhook's secret in GitHub (required, at least 20 characters)
//   REQUESTS_DIR            directory the host watches (default /requests)
//   RELEASE_WORKFLOW        name of the workflow that publishes the images (default Release)
//   PORT                    default 9000
import { createHmac, timingSafeEqual } from 'node:crypto'
import { accessSync, constants, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'

export const WEBHOOK_PATH = '/hooks/update'
const MAX_BODY_BYTES = 2 * 1024 * 1024

/** Checks GitHub's X-Hub-Signature-256 header (HMAC-SHA256 of the raw body). */
export function verifySignature(secret, body, header) {
  if (typeof header !== 'string' || !header.startsWith('sha256=')) return false
  const expected = Buffer.from(createHmac('sha256', secret).update(body).digest('hex'))
  const given = Buffer.from(header.slice('sha256='.length))
  return given.length === expected.length && timingSafeEqual(given, expected)
}

/**
 * Decides whether a delivery asks for an update. A published release whose images may still be
 * building counts (the host waits for them); so does the successful end of the release workflow.
 * @returns {{ update: boolean, reason: string, version?: string }}
 */
export function decide(event, payload, releaseWorkflow = 'Release') {
  if (event === 'ping') return { update: false, reason: 'ping' }
  if (event === 'release') {
    const release = payload?.release ?? {}
    if (!['published', 'released'].includes(payload?.action)) {
      return { update: false, reason: `release ${payload?.action}` }
    }
    if (release.draft || release.prerelease)
      return { update: false, reason: 'pre-release or draft' }
    return { update: true, reason: 'release published', version: release.tag_name }
  }
  if (event === 'workflow_run') {
    const run = payload?.workflow_run ?? {}
    if (payload?.action !== 'completed')
      return { update: false, reason: `workflow ${payload?.action}` }
    if (run.name !== releaseWorkflow) return { update: false, reason: `workflow ${run.name}` }
    if (run.conclusion !== 'success')
      return { update: false, reason: `release workflow ${run.conclusion}` }
    return { update: true, reason: 'release images published', version: run.head_branch }
  }
  return { update: false, reason: `event ${event}` }
}

/** Only for the file name and the log: never trusted by the host. */
function safeLabel(value) {
  return String(value ?? 'unknown')
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .slice(0, 40)
}

export function writeRequest(dir, event, version, now = new Date()) {
  const stamp = now.toISOString().replace(/[:.]/g, '-')
  const file = join(dir, `${stamp}-${safeLabel(event)}-${safeLabel(version)}`)
  writeFileSync(file, '', { flag: 'w' })
  return file
}

export function createWebhookServer({ secret, requestsDir, releaseWorkflow, log = console.log }) {
  return createServer((req, res) => {
    const reply = (status, text) => {
      res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end(text + '\n')
    }
    const path = (req.url ?? '').split('?')[0]
    if (req.method === 'GET' && path === '/health') return reply(200, 'ok')
    if (path !== WEBHOOK_PATH) return reply(404, 'not found')
    if (req.method !== 'POST') return reply(405, 'method not allowed')

    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reply(413, 'payload too large')
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (res.writableEnded) return
      const body = Buffer.concat(chunks)
      const delivery = safeLabel(req.headers['x-github-delivery'])
      if (!verifySignature(secret, body, req.headers['x-hub-signature-256'])) {
        log(`delivery ${delivery}: rejected, bad signature`)
        return reply(401, 'bad signature')
      }
      let payload
      try {
        payload = JSON.parse(body.toString('utf8'))
      } catch {
        return reply(400, 'body is not JSON (set the content type to application/json)')
      }
      const event = String(req.headers['x-github-event'] ?? '')
      const decision = decide(event, payload, releaseWorkflow)
      if (!decision.update) {
        log(`delivery ${delivery}: ignored (${decision.reason})`)
        return reply(200, `ignored: ${decision.reason}`)
      }
      try {
        writeRequest(requestsDir, event, decision.version)
      } catch (error) {
        log(`delivery ${delivery}: could not write the request: ${error.message}`)
        return reply(500, 'could not queue the update')
      }
      log(
        `delivery ${delivery}: update requested (${decision.reason}, ${safeLabel(decision.version)})`,
      )
      return reply(202, 'update requested')
    })
  })
}

function main() {
  const secret = process.env.UPDATE_WEBHOOK_SECRET ?? ''
  const requestsDir = process.env.REQUESTS_DIR || '/requests'
  const releaseWorkflow = process.env.RELEASE_WORKFLOW || 'Release'
  const port = Number(process.env.PORT || 9000)
  if (secret.length < 20) {
    console.error('UPDATE_WEBHOOK_SECRET must be set (at least 20 characters).')
    process.exit(1)
  }
  try {
    accessSync(requestsDir, constants.W_OK)
  } catch {
    console.error(
      `${requestsDir} is not writable by uid ${process.getuid?.()} (run the installer).`,
    )
    process.exit(1)
  }
  const server = createWebhookServer({ secret, requestsDir, releaseWorkflow })
  server.listen(port, () => console.log(`Update webhook listening on :${port}${WEBHOOK_PATH}`))
  const stop = () => server.close(() => process.exit(0))
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
}

if (import.meta.main) main()
