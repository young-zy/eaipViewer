// Only production builds inject BUILD_ID and ASSETS. Leave Vite's dev server and HMR uncached.
const shell = typeof BUILD_ID === 'undefined' ? null : 'eaip-app-' + self.registration.scope + '-' + BUILD_ID
const root = new URL('__eaip/', self.registration.scope).href
const challenged = response => response?.headers.get('cf-mitigated') === 'challenge'

async function notifyChallenge(url, clientId) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  for (const client of clients) {
    if (client.url.startsWith(self.registration.scope) && (!clientId || client.id === clientId)) {
      client.postMessage({ type: 'eaip-challenge', url })
    }
  }
}

async function installShell() {
  // Validate the entire release before writing anything to the new cache.
  const assets = await Promise.all(ASSETS.map(async path => {
    const url = new URL(path, self.registration.scope).href
    const response = await fetch(url, { cache: 'no-store' })
    if (challenged(response)) {
      await notifyChallenge(url)
      throw Error('Cloudflare verification required')
    }
    if (response.status !== 200) throw Error('Cannot cache ' + path)
    return [url, response]
  }))
  const cache = await caches.open(shell)
  await Promise.all(assets.map(([url, response]) => cache.put(url, response)))
}
self.addEventListener('install', event => {
  if (shell) event.waitUntil(installShell())
})
self.addEventListener('message', event => {
  if (!shell) return
  if (event.data?.type === 'eaip-build-query') {
    event.source?.postMessage({ type: 'eaip-build', id: BUILD_ID })
  }
  if (event.data?.type === 'eaip-activate' && event.data.id === BUILD_ID) {
    event.waitUntil(self.skipWaiting())
  }
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of shell ? await caches.keys() : []) {
      if (name !== shell && name.startsWith('eaip-app-' + self.registration.scope + '-')) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

async function local(request, context) {
  const [version, origin, ...path] = context.slice(root.length).split('/')
  const url = request.url.startsWith(root) ? decodeURIComponent(origin) + '/' + path.join('/') : request.url
  const response = await caches.match(url, { cacheName: 'eaip-documents-' + version })
  if (!response || challenged(response)) return new Response('本版本未缓存该资源', { status: 404 })
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range'))
  if (!range) return response
  const blob = await response.blob()
  const start = Number(range[1])
  const end = Math.min(Number(range[2] || blob.size - 1), blob.size - 1)
  if (start > end) return new Response(null, { status: 416 })
  return new Response(blob.slice(start, end + 1, blob.type), { status: 206, headers: {
    'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size,
    'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes',
  } })
}

// A cached entry page must not hide a top-level Cloudflare challenge.
async function navigate(request, index) {
  let response
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 8000)
  try {
    response = await fetch(request, { cache: 'no-store', signal: controller.signal })
    if (challenged(response) || response.status < 500) return response
  } catch (error) {
    if (request.signal?.aborted) throw error
  } finally {
    clearTimeout(timeout)
  }
  const cached = await caches.match(index, { cacheName: shell })
  return cached && !challenged(cached) ? cached : response || Response.error()
}

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== location.origin || url.pathname.startsWith('/cdn-cgi/')) return
  if (url.searchParams.has('eaip-verify') && request.mode === 'navigate') return
  if (shell && request.mode === 'navigate' && request.destination === 'document') {
    const index = new URL('index.html', self.registration.scope)
    if (url.pathname === new URL(self.registration.scope).pathname || url.pathname === index.pathname) {
      event.respondWith(navigate(request, index.href))
      return
    }
  }
  if (!shell && !request.url.startsWith(root) && !request.referrer.startsWith(root) &&
      !url.pathname.includes('/Data/')) return
  event.respondWith((async () => {
    if (request.url.startsWith(root)) return local(request, request.url)
    const client = event.clientId && await self.clients.get(event.clientId)
    if (client && client.url.startsWith(root)) return local(request, client.url)
    const cache = shell && request.cache !== 'no-store' ? await caches.open(shell) : null
    url.hash = ''
    const hit = await cache?.match(url.href === self.registration.scope ? new URL('index.html', self.registration.scope).href : request)
    if (hit && !challenged(hit)) return hit
    const result = await fetch(request)
    if (challenged(result)) {
      if (event.clientId || request.destination === 'iframe') await notifyChallenge(request.url, event.clientId)
      return result
    }
    if (cache && result.status === 200 && url.href.startsWith(new URL('pdfjs/', self.registration.scope).href)) {
      await cache.put(request, result.clone())
    }
    return result
  })())
})
