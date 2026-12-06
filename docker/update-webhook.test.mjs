// Tests for the update webhook (docker/update-webhook.mjs): node --test docker/
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { createWebhookServer, decide, verifySignature } from './update-webhook.mjs'

const SECRET = 'a-webhook-secret-for-the-tests'
const sign = (body, secret = SECRET) =>
  'sha256=' + createHmac('sha256', secret).update(body).digest('hex')

describe('verifySignature', () => {
  const body = Buffer.from('{"zen":"Keep it logically awesome."}')
  it('accepts the signature of the body', () => {
    assert.equal(verifySignature(SECRET, body, sign(body)), true)
  })
  it('rejects another secret, another body, a missing or malformed header', () => {
    assert.equal(verifySignature(SECRET, body, sign(body, 'another-secret-entirely')), false)
    assert.equal(verifySignature(SECRET, Buffer.from('{}'), sign(body)), false)
    assert.equal(verifySignature(SECRET, body, undefined), false)
    assert.equal(verifySignature(SECRET, body, 'sha1=abc'), false)
    assert.equal(verifySignature(SECRET, body, 'sha256=abc'), false)
  })
})

describe('decide', () => {
  const release = (action, extra = {}) => ({
    action,
    release: { tag_name: 'v1.2.0', draft: false, prerelease: false, ...extra },
  })
  const run = (action, extra = {}) => ({
    action,
    workflow_run: { name: 'Release', conclusion: 'success', head_branch: 'v1.2.0', ...extra },
  })

  it('updates for a published release', () => {
    assert.deepEqual(decide('release', release('published')), {
      update: true,
      reason: 'release published',
      version: 'v1.2.0',
    })
    assert.equal(decide('release', release('released')).update, true)
  })
  it('ignores pre-releases, drafts and other release actions', () => {
    assert.equal(decide('release', release('published', { prerelease: true })).update, false)
    assert.equal(decide('release', release('published', { draft: true })).update, false)
    assert.equal(decide('release', release('created')).update, false)
    assert.equal(decide('release', release('deleted')).update, false)
  })
  it('updates when the release workflow succeeded', () => {
    assert.deepEqual(decide('workflow_run', run('completed')), {
      update: true,
      reason: 'release images published',
      version: 'v1.2.0',
    })
  })
  it('ignores other workflows, failed or unfinished runs', () => {
    assert.equal(decide('workflow_run', run('completed', { name: 'CI' })).update, false)
    assert.equal(decide('workflow_run', run('completed', { conclusion: 'failure' })).update, false)
    assert.equal(decide('workflow_run', run('requested')).update, false)
    assert.equal(
      decide('workflow_run', run('completed', { name: 'Deploy' }), 'Deploy').update,
      true,
    )
  })
  it('ignores pings and other events', () => {
    assert.equal(decide('ping', { zen: 'x' }).update, false)
    assert.equal(decide('push', {}).update, false)
  })
})

describe('server', () => {
  let dir, server, url
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'update-webhook-'))
    server = createWebhookServer({
      secret: SECRET,
      requestsDir: dir,
      releaseWorkflow: 'Release',
      log: () => {},
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    url = `http://127.0.0.1:${server.address().port}`
  })
  after(() => {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const post = (event, payload, { signature, path = '/hooks/update' } = {}) => {
    const body = JSON.stringify(payload)
    return fetch(url + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-GitHub-Event': event,
        'X-GitHub-Delivery': 'test-delivery',
        'X-Hub-Signature-256': signature ?? sign(body),
      },
      body,
    })
  }
  const published = { action: 'published', release: { tag_name: 'v1.2.0' } }

  it('answers the health check', async () => {
    const res = await fetch(url + '/health')
    assert.equal(res.status, 200)
  })
  it('rejects a bad signature and writes nothing', async () => {
    const res = await post('release', published, { signature: 'sha256=' + '0'.repeat(64) })
    assert.equal(res.status, 401)
    assert.deepEqual(readdirSync(dir), [])
  })
  it('acknowledges a ping without requesting an update', async () => {
    const res = await post('ping', { zen: 'Design for failure.' })
    assert.equal(res.status, 200)
    assert.deepEqual(readdirSync(dir), [])
  })
  it('writes a request for a published release', async () => {
    const res = await post('release', published)
    assert.equal(res.status, 202)
    const files = readdirSync(dir)
    assert.equal(files.length, 1)
    assert.match(files[0], /-release-v1\.2\.0$/)
  })
  it('answers 404 elsewhere and 405 for other methods', async () => {
    assert.equal((await post('release', published, { path: '/other' })).status, 404)
    assert.equal((await fetch(url + '/hooks/update')).status, 405)
  })
})
