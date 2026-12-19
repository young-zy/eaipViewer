// Only production builds inject BUILD_ID and ASSETS. Leave Vite's dev server and HMR uncached.
const shell = typeof BUILD_ID === 'undefined' ? null : 'eaip-app-' + self.registration.scope + '-' + ji
const root = new URL('__eaip/', self.registration.scope).href
self.addEventListener('install', event => {
  if (shell) event.waitUntil(caches.open(shell).then(cache => cache.addAll(ASSETS)))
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
  if (!response) return new Response('本版本未缓存该资源', { status: 404 })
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

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  if (!shell && !request.url.startsWith(root) && !request.referrer.startsWith(root)) return
  event.respondWith((async () => {
    if (request.url.startsWith(root)) return local(request, request.url)
    const client = event.clientId && await self.clients.get(event.clientId)
    if (client && client.url.startsWith(root)) return local(request, client.url)
    const url = new URL(request.url)
    if (!shell || url.origin !== location.origin || request.cache === 'no-store') return fetch(request)
    const cache = await caches.open(shell)
    url.hash = ''
    const hit = await cache.match(url.href === self.registration.scope ? new URL('index.html', self.registration.scope).href : request)
    if (hit) return hit
    const result = await fetch(request)
    if (result.ok && url.href.startsWith(new URL('pdfjs/', self.registration.scope).href)) {
      await cache.put(request, result.clone())
    }
    return result
  })())
})
