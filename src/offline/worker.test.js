import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const script = readFileSync(new URL('../../offline-worker.js', import.meta.url), 'utf8')
const scope = 'https://example.org/'

function worker(fetch, cached, overrides = {}) {
  const events = {}
  const writes = []
  const messages = []
  let activations = 0
  const client = { id: 'viewer', url: scope, postMessage: message => messages.push(message) }
  runInNewContext(script, {
    URL, Response, fetch, AbortController, setTimeout, clearTimeout,
    location: new URL(scope), BUILD_ID: 2, ASSETS: ['index.html', 'app.js'],
    self: {
      skipWaiting: async () => { activations++ },
      registration: { scope },
      clients: { get: async () => client, matchAll: async () => [client], claim: async () => {} },
      addEventListener: (name, callback) => { events[name] = callback },
    },
    caches: {
      match: async url => url === scope + 'index.html' ? cached : undefined,
      open: async () => ({ match: async () => cached, put: key => writes.push(key) }),
      ...overrides,
    },
  })
  return { events, writes, messages, activations: () => activations }
}

test('only explicit activation of the matching website build skips waiting', async () => {
  const { events, activations } = worker()
  let reply
  events.message({ data: { type: 'eaip-build-query' }, source: { postMessage: data => { reply = data } } })
  assert.equal(reply.type, 'eaip-build')
  assert.equal(reply.id, 2)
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

const index = (id = 2) => new Response('<html data-build="' + id + '">', { headers: { 'Content-Type': 'text/html' } })
const scriptResponse = () => new Response('script', { headers: { 'Content-Type': 'text/javascript; charset=UTF-8' } })

for (const status of [200, 403]) {
  test('challenge ' + status + ' aborts installation before any cache writes', async () => {
    const { events, writes, messages } = worker(url => url.endsWith('app.js')
      ? new Response('verify', { status, headers: { 'cf-mitigated': 'challenge' } })
      : index())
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
    scriptResponse(),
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

test('installation rejects HTML scripts and stale entry pages before writing', async () => {
  for (const [page, js, error] of [
    [index(), index(), /Cannot cache app.js/],
    [index(1), scriptResponse(), /does not match/],
    [index(), scriptResponse(), null],
  ]) {
    const { events, writes } = worker(url => url.endsWith('.js') ? js : page)
    let install
    events.install({ waitUntil: promise => { install = promise } })
    if (error) await assert.rejects(install, error)
    else await install
    assert.equal(writes.length, error ? 0 : 2)
  }
})

test('PDF.js fetch survives a full or inaccessible cache', async () => {
  const full = () => { throw new DOMException('Full', 'QuotaExceededError') }
  for (const open of [full, () => ({ match: () => undefined, put: full })]) {
    const { events } = worker(() => new Response('font'), null, { open })
    let result
    events.fetch({ request: new Request(scope + 'pdfjs/font.ttf'), respondWith: p => { result = p } })
    assert.equal(await (await result).text(), 'font')
  }
})

test('crossorigin PDF viewer preloads match URL-only precache entries with Vary: Origin', async () => {
  for (const [file, mime] of [['pdfViewer-123.css', 'text/css'], ['pdfViewer-123.js', 'text/javascript']]) {
    const url = scope + 'assets/' + file
    const cached = new Response('cached', { headers: { 'Content-Type': mime, Vary: 'Origin' } })
    const { events } = worker(() => { throw Error('offline') }, null, {
      open: async () => ({ match: key => key === url ? cached : undefined }),
    })
    let result
    const request = new Request(url, { headers: { Origin: new URL(scope).origin } })
    events.fetch({ request, respondWith: promise => { result = promise } })
    assert.equal(await (await result).text(), 'cached')
  }
})

test('previous website chunks remain available to an old tab without using document caches', async () => {
  const prefix = 'eaip-app-' + scope + '-'
  const deleted = []
  const { events } = worker(() => { throw Error('offline') }, null, {
    keys: () => [prefix + 0, 'eaip-documents-1', prefix + 1, prefix + 2],
    delete: name => deleted.push(name),
    match: (_, options) => options.cacheName === prefix + 1 ? scriptResponse() : undefined,
  })
  let result
  events.activate({ waitUntil: p => { result = p } })
  await result
  assert.deepEqual(deleted, [])
  events.fetch({ request: new Request(scope + 'assets/old.js'), respondWith: p => { result = p } })
  assert.equal(await (await result).text(), 'script')
  events.message({
    data: { type: 'eaip-build-query', pageBuild: 2 },
    source: { id: 'viewer', postMessage() {} },
    waitUntil: p => { result = p },
  })
  await result
  assert.deepEqual(deleted.sort(), [prefix + 0, prefix + 1])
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

test('online iframe retries the package directory spelling only for a 404', async () => {
  const url = scope + 'Data/HtmlTemplate/Html/AOI_AIP.html?jsId=abc'
  for (const status of [404, 403]) {
    const calls = []
    const { events } = worker(request => {
      calls.push(request.url || request)
      return new Response('', { status })
    })
    let result
    events.fetch({
      request: { url, destination: 'iframe', method: 'GET' },
      respondWith: promise => { result = promise },
    })
    await result
    assert.deepEqual(calls, status === 404 ? [url, url.replace('/Html/', '/HTML/')] : [url])
  }
})
