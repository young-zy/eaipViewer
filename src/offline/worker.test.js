import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const script = readFileSync(new URL('../../offline-worker.js', import.meta.url), 'utf8')
const scope = 'https://example.org/'

function worker(fetch, cached) {
  const events = {}
  const writes = []
  const messages = []
  let activations = 0
  const client = { id: 'viewer', url: scope, postMessage: message => messages.push(message) }
  runInNewContext(script, {
    URL, Response, fetch, AbortController, setTimeout, clearTimeout,
    location: new URL(scope), BUILD_ID: 'test', ASSETS: ['index.html', 'app.js'],
    self: {
      skipWaiting: async () => { activations++ },
      registration: { scope },
      clients: { get: async () => client, matchAll: async () => [client] },
      addEventListener: (name, callback) => { events[name] = callback },
    },
    caches: {
      match: async url => url === scope + 'index.html' ? cached : undefined,
      open: async () => ({ match: async () => cached, put: key => writes.push(key) }),
    },
  })
  return { events, writes, messages, activations: () => activations }
}

test('only explicit activation of the matching website build skips waiting', async () => {
  const { events, activations } = worker()
  let reply
  events.message({ data: { type: 'eaip-build-query' }, source: { postMessage: data => { reply = data } } })
  assert.equal(reply.type, 'eaip-build')
  assert.equal(reply.id, 'test')
  events.message({ data: { type: 'eaip-activate', id: 'old' } })
  assert.equal(activations(), 0)
  let done
  events.message({ data: { type: 'eaip-activate', id: reply.id }, waitUntil: task => { done = task } })
  await done
  assert.equal(activations(), 1)
})

test('cached entry exposes challenges, loads the verified page and still works offline', async () => {
  const { events, writes } = worker((request, options) => {
    assert.equal(options.cache, 'no-store')
    if (request.url.endsWith('?offline')) throw Error('offline')
    if (request.url.endsWith('index.html')) return new Response('verified')
    return new Response('verify', { status: 403, headers: { 'cf-mitigated': 'challenge' } })
  }, new Response('cached'))
  for (const [path, expected] of [['', 'verify'], ['index.html', 'verified'], ['?offline', 'cached']]) {
    let result
    events.fetch({
      request: { method: 'GET', mode: 'navigate', destination: 'document', url: scope + path },
      respondWith: promise => { result = promise },
    })
    assert.equal(await (await result).text(), expected)
  }
  assert.equal(writes.length, 0)
})

test('no-store data and iframe challenges reach the viewer', async () => {
  const { events, messages } = worker(() => new Response('verify', { headers: { 'cf-mitigated': 'challenge' } }))
  for (const destination of ['', 'iframe']) {
    let result
    events.fetch({
      request: { method: 'GET', url: scope + 'Data/file', cache: 'no-store', destination },
      clientId: destination ? '' : 'viewer',
      respondWith: promise => { result = promise },
    })
    await result
  }
  assert.equal(messages.length, 2)
})

for (const status of [200, 403]) {
  test('challenge ' + status + ' aborts installation before any cache writes', async () => {
    const { events, writes, messages } = worker(url => url.endsWith('app.js')
      ? new Response('verify', { status, headers: { 'cf-mitigated': 'challenge' } })
      : new Response('viewer'))
    let install
    events.install({ waitUntil: promise => { install = promise } })
    await assert.rejects(install, /verification required/)
    assert.equal(writes.length, 0)
    assert.equal(messages[0].url, scope + 'app.js')
  })
}

test('PDF.js caches only the successful retry and reports only challenges', async () => {
  const { events, writes, messages } = worker(() => responses.shift())
  const responses = [
    new Response('verify', { headers: { 'cf-mitigated': 'challenge' } }),
    new Response('denied', { status: 403 }),
    new Response('script'),
  ]
  const request = new Request(scope + 'pdfjs/viewer.js')
  for (const expected of [0, 0, 1]) {
    let result
    events.fetch({ request, clientId: 'viewer', respondWith: promise => { result = promise } })
    await result
    assert.equal(writes.length, expected)
    assert.equal(messages.length, 1)
    assert.equal(messages[0].type, 'eaip-challenge')
  }
})

test('verification navigation and Cloudflare endpoints go directly to the network', () => {
  const { events } = worker()
  for (const path of ['?eaip-verify=1', 'cdn-cgi/challenge-platform/script.js']) {
    events.fetch({
      request: { method: 'GET', url: scope + path, mode: 'navigate' },
      respondWith: () => assert.fail('unexpected interception'),
    })
  }
})
