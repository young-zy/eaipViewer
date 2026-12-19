import { ref } from 'vue'
import { alternateTemplateUrl } from './template.js'

const base = import.meta.env.VITE_DATA_BASE_URL || ''
export const source = new URL(base + '/Data/', location.href).href
export const customerUrl = base ? source + 'Customers.js' : new URL(import.meta.env.BASE_URL + 'Data/Customers.js', location.href).href
export const absolute = path => new URL(base + path, location.href).href
export const key = version => JSON.stringify([source, version])
export const cacheName = version => 'eaip-documents-' + encodeURIComponent(key(version))

let database
export async function db(store, method, ...args) {
  database ||= new Promise((resolve, reject) => {
    const request = indexedDB.open('eaip-offline', 2)
    request.onupgradeneeded = () => {
      for (const name of ['versions', 'settings', 'catalogs']) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name)
      }
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
  const connection = await database
  return new Promise((resolve, reject) => {
    const tx = connection.transaction(store, method.startsWith('get') ? 'readonly' : 'readwrite')
    const result = tx.objectStore(store)[method](...args)
    tx.oncomplete = () => resolve(result.result)
    tx.onabort = () => reject(tx.error)
  })
}

export const challengeUrl = ref('')
export class ChallengeError extends Error {
  constructor() {
    super('需要完成 Cloudflare 安全验证')
  }
}

export function reportChallenge(url) {
  const target = new URL(url, location.href)
  if (!challengeUrl.value && (target.origin === location.origin || target.origin === new URL(source).origin)) {
    challengeUrl.value = target.href
  }
}

export async function network(url, timeout = 30000, retry = false) {
  if (challengeUrl.value && !retry) throw new ChallengeError()
  const options = { cache: 'no-store', signal: AbortSignal.timeout(timeout) }
  let response = await fetch(url, options)
  if (response.status === 404 && response.headers.get('cf-mitigated') !== 'challenge') {
    const alternate = alternateTemplateUrl(url)
    if (alternate) response = await fetch(alternate, options)
  }
  if (response.headers.get('cf-mitigated') === 'challenge') {
    reportChallenge(url)
    throw new ChallengeError()
  }
  if (response.status !== 200) throw Object.assign(Error('请求失败 ' + response.status), { status: response.status })
  return response
}

export function localUrl(version, url) {
  const path = new URL(url)
  return new URL('__eaip/' + encodeURIComponent(key(version)) + '/' +
    encodeURIComponent(path.origin) + path.pathname + path.search + path.hash, document.baseURI).href
}

// Keep the original directory hierarchy so relative iframe and CSS references resolve offline.
export function dependencies(text, url, html) {
  const links = new Set()
  function add(path, base) {
    if (!path || /^(#|data:|javascript:|blob:)/i.test(path)) return
    const target = new URL(path, base)
    if (target.origin !== new URL(source).origin || target.pathname.startsWith('/cdn-cgi/')) return
    target.hash = ''
    links.add(target.href)
  }
  function css(value, base) {
    for (const match of value.matchAll(/(?:url\(\s*|@import\s+)["']?([^"')\s]+)/gi)) add(match[1], base)
  }
  if (html) {
    const doc = new DOMParser().parseFromString(text, 'text/html')
    const base = new URL(doc.querySelector('base[href]')?.getAttribute('href') || url, url)
    for (const node of doc.querySelectorAll('[src],link[rel=stylesheet],object[data],[srcset],[style],style')) {
      add(node.getAttribute('src') || node.getAttribute('href') || node.getAttribute('data'), base)
      for (const item of (node.getAttribute('srcset') || '').split(',')) add(item.trim().split(/\s/)[0], base)
      css(node.tagName === 'STYLE' ? node.textContent : node.getAttribute('style') || '', base)
    }
  } else css(text, url)
  return links
}
