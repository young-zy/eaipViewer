// Only production builds inject BUILD_ID and ASSETS. Leave Vite's dev server and HMR uncached.
const prefix = 'eaip-app-' + self.registration.scope + '-'
const shell = typeof BUILD_ID === 'undefined' ? null : prefix + BUILD_ID
const root = new URL('__eaip/', self.registration.scope).href
const challenged = response => response?.headers.get('cf-mitigated') === 'challenge'

function validAsset(path, response) {
  if (!response || response.status !== 200 || challenged(response)) return false
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (path.endsWith('index.html')) return mime === 'text/html'
  if (/\.m?js$/i.test(path)) return /^(application|text)\/(x-)?(java|ecma)script$/.test(mime)
  if (path.endsWith('.css')) return mime === 'text/css'
  return mime !== 'text/html' && mime !== 'application/xhtml+xml'
}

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
    if (!validAsset(path, response)) throw Error('Cannot cache ' + path + ': ' + response.status + ' ' + response.headers.get('content-type'))
    if (path === 'index.html' && !(await response.clone().text()).includes('data-build="' + BUILD_ID + '"')) {
      throw Error('index.html does not match the website build')
    }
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
    if (event.data.pageBuild === BUILD_ID && event.source?.id) {
      event.waitUntil(cleanupShells(event.source.id))
    }
  }
  if (event.data?.type === 'eaip-activate' && event.data.id === BUILD_ID) {
    event.waitUntil(self.skipWaiting())
  }
})
async function olderShells() {
  return (await caches.keys()).filter(name => name.startsWith(prefix) &&
    /^\d+$/.test(name.slice(prefix.length)) && Number(name.slice(prefix.length)) < BUILD_ID).reverse()
}

async function cleanupShells(currentClient) {
  if (!shell) return
  try {
    // Keep every older build until no other window can still import its chunks.
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (windows.some(client => client.url.startsWith(self.registration.scope) && client.id !== currentClient)) return
    await Promise.all((await olderShells()).map(name => caches.delete(name)))
  } catch (error) {
    console.warn('Cannot clean up old website caches', error)
  }
}

self.addEventListener('activate', event => {
  event.waitUntil(cleanupShells().then(() => self.clients.claim()))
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
    const asset = url.href.startsWith(new URL('assets/', self.registration.scope).href)
    const pdf = url.href.startsWith(new URL('pdfjs/', self.registration.scope).href)
    let cache
    if (shell && request.cache !== 'no-store' && (asset || pdf)) {
      try {
        cache = await caches.open(shell)
        // installShell stores hashed assets by URL. Vite's crossorigin preloads
        // add Origin, which otherwise misses R2 responses with Vary: Origin.
        const key = asset ? url.href : request
        const hit = await cache.match(key)
        if (validAsset(url.pathname, hit)) return hit
        if (asset) {
          for (const cacheName of await olderShells()) {
            const prior = await caches.match(key, { cacheName })
            if (validAsset(url.pathname, prior)) return prior
          }
        }
      } catch (error) {
        console.warn('Website cache unavailable', error)
      }
    }
    let result = await fetch(request)
    // Direct online reading uses iframe/image requests. Managed downloads
    // handle the same fallback in storage.js, including before worker activation.
    if (result.status === 404 && !challenged(result) &&
        ['iframe', 'image'].includes(request.destination) && /\/HtmlTemplate\/Html\//i.test(url.pathname)) {
      url.pathname = url.pathname.replace(/\/HtmlTemplate\/Html\//i, part =>
        part === '/HtmlTemplate/HTML/' ? '/HtmlTemplate/Html/' : '/HtmlTemplate/HTML/')
      result = await fetch(url.href, { credentials: request.credentials, signal: request.signal })
    }
    if (challenged(result)) {
      if (event.clientId || request.destination === 'iframe') await notifyChallenge(request.url, event.clientId)
      return result
    }
    if (cache && pdf && validAsset(url.pathname, result)) {
      try { await cache.put(request, result.clone()) }
      catch (error) { console.warn('Cannot cache PDF.js resource', error) }
    }
    return result
  })())
})
