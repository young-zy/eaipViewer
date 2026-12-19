import { updateFile } from './treeIndex.js'
import { templateScript, templateImages, decorative } from './template.js'
import { reactive, computed, toRaw } from 'vue'
import { parseCustomer, compareVersions, notice, validity } from './version.js'
import { source, customerUrl, absolute, key, cacheName, network, db, dependencies, localUrl, challengeUrl, ChallengeError } from './storage.js'

export const library = reactive({
  versions: [], selected: '', online: '', checked: 0, now: Date.now(), ready: false,
  reminders: {}, checking: false, busy: '', error: '', open: false, supported: false,
  autoCache: false, savingPreference: false,
})
const s = library
export const current = computed(() => s.versions.find(v => v.DataVersion === s.selected))
export const dueWithoutUpdate = (v = current.value) =>
  !!s.online && v?.DataVersion === s.online && validity(v, s.now) === '已到截止日期'
export const status = computed(() => current.value ? notice(current.value, s.online, s.now) : '')
export const newer = computed(() => compareVersions(s.online, s.selected) === 1)
const settings = () => db('settings', 'put', {
  autoCache: s.autoCache,
  selected: s.selected, checked: s.checked, last: s.online || s.last, reminders: { ...s.reminders },
}, source)

export async function setAutoCache(enabled) {
  if (s.savingPreference) return
  const previous = s.autoCache
  s.savingPreference = true
  s.autoCache = enabled
  try {
    await settings()
  } catch {
    s.autoCache = previous
    s.error = '未能保存自动缓存设置，请重试。'
  } finally {
    s.savingPreference = false
  }
}

function persist(v) {
  const record = { ...toRaw(v) }
  delete record.catalogs
  return db('versions', 'put', record, key(v.DataVersion))
}
const latest = async retry => parseCustomer(await (await network(customerUrl, 8000, retry)).text())

export function tick() {
  const previous = s.now
  s.now = Date.now()
  if (s.ready && !s.checking && current.value && s.online &&
      validity(current.value, previous) !== '已到截止日期' &&
      validity(current.value, s.now) === '已到截止日期') {
    check()
    return
  }
  if (!current.value || s.checking || !s.ready || challengeUrl.value) return
  if (!newer.value && validity(current.value, s.now) !== '已到截止日期') return
  const day = Math.floor((s.now + 28800000) / 86400000)
  const token = JSON.stringify([s.selected, s.online, status.value])
  if (s.reminders[token] !== day) {
    s.reminders[token] = day
    s.open = true
    settings().catch(console.warn)
  }
}

export async function check(retry = false) {
  if (s.checking || (challengeUrl.value && retry !== true)) return
  s.checking = true
  s.now = Date.now()
  s.error = ''
  try {
    const info = await latest(retry === true)
    if (retry === true) challengeUrl.value = ''
    s.online = s.last = info.DataVersion
    s.checked = Date.now()
    let version = s.versions.find(v => v.DataVersion === s.online)
    if (!version) {
      version = { ...info, source, catalogs: {}, files: {} }
      s.versions.unshift(version)
    } else Object.assign(version, info)
    if (!current.value) s.selected = s.online
    try {
      await persist(version)
      await settings()
    } catch {
      s.supported = false
      s.error = '本地存储不可用，当前仅支持在线阅读。'
    }
  } catch (e) {
    s.online = ''
    s.error = e instanceof ChallengeError ? '' : '检查失败，保留本地资料。' + e.message
  } finally {
    s.checking = false
    tick()
  }
}

// Rebuild the dependency graph for old downloads without contacting the server.
// All query variants of a physical template share its static markup.
async function auditTemplates(v) {
  const files = toRaw(v.files)
  const pages = Object.keys(files).filter(url => files[url].document && /_AIP\.html/i.test(url))
  if (!pages.length || !window.caches) return
  const cache = await caches.open(cacheName(v.DataVersion))
  const stored = new Set((await cache.keys()).map(request => request.url))
  const parsed = new Map()
  async function links(url, page, script) {
    const html = url === page
    const key = html ? url.split('?')[0] : url
    if (parsed.has(key)) return parsed.get(key)
    if (url === script && files[url]?.images) return files[url].images
    const response = await cache.match(url)
    if (!response) return null
    if (url === script && /text\/html/i.test(response.headers.get('content-type'))) return null
    const text = await response.text()
    const children = url === script ? templateImages(text, page) : [...dependencies(text, url, html)]
    if (url === script && files[url]) files[url].images = children
    parsed.set(key, children)
    return children
  }
  for (const page of pages) {
    const script = templateScript(page)
    if (!script) continue
    const queue = new Set([page, script])
    let complete = true
    for (const url of queue) {
      if (!stored.has(url)) {
        if (!decorative(url)) complete = false
        continue
      }
      if (url === page || url === script || /\.css($|\?)/i.test(url)) {
        const children = await links(url, page, script)
        if (!children) complete = false
        else for (const child of children) queue.add(child)
      }
    }
    files[page].complete = complete
  }
}

export async function init() {
  try {
    const saved = await db('settings', 'get', source)
    Object.assign(s, saved)
    s.versions = (await db('versions', 'getAll')).filter(v => v.source === source)
      .sort((a, b) => compareVersions(b.DataVersion, a.DataVersion) || 0)
    await Promise.all(s.versions.map(async v => {
      await auditTemplates(v).catch(console.warn)
      v.catalogs = await db('catalogs', 'get', key(v.DataVersion)) || v.catalogs || {}
    }))
    if (!current.value) s.selected = s.versions[0]?.DataVersion || ''
    s.supported = !!window.caches && !!navigator.serviceWorker && new URL(source).origin === location.origin
  } catch (e) { console.warn(e) }
  await check()
  s.ready = true
  tick()
}

export async function select(version) {
  s.selected = version
  await settings().catch(console.warn)
  tick()
}

export async function remove(versions) {
  if (s.busy || s.checking) return
  s.busy = '删除中'
  try {
    for (const id of versions) {
      s.versions = s.versions.filter(v => v.DataVersion !== id)
      if (window.caches) await caches.delete(cacheName(id))
      await db('catalogs', 'delete', key(id))
      await db('versions', 'delete', key(id))
    }
  } finally {
    s.busy = ''
    if (!current.value) await select(s.versions[0]?.DataVersion || '')
  }
}

async function verify(v) {
  const info = await latest()
  if (info.DataVersion !== v.DataVersion) {
    if (s.online === v.DataVersion) {
      s.online = ''
      check()
    }
    throw Error('线上版本已变化，请重新检查更新')
  }
}

export async function rowsFor(file, v = current.value) {
  const url = source + 'JsonPath/' + file + '.JSON'
  if (!v) {
    if (s.last) throw Error('没有可用的本地版本，请检查更新')
    return (await network(url)).json()
  }
  const snapshot = v.catalogs[file]
  if (s.online === v.DataVersion) {
    try {
      const rows = await (await network(url)).json()
      if (!Array.isArray(rows)) throw Error('目录格式错误')
      await verify(v)
      if (!s.versions.includes(v)) throw Error('该版本已删除')
      v.catalogs[file] = rows
      await db('catalogs', 'put', toRaw(v.catalogs), key(v.DataVersion)).catch(console.warn)
      return structuredClone(rows)
    } catch (e) { if (!snapshot || (s.busy && e instanceof ChallengeError)) throw e }
  }
  if (!snapshot) throw Error('本版本未缓存该目录')
  return JSON.parse(JSON.stringify(snapshot))
}

const pending = new Map()
async function cacheFile(v, path, type, refresh, shared) {
  const version = v.DataVersion
  const url = absolute(path)
  if (new URL(url).origin !== location.origin) throw Error('仅支持同源离线文档')
  const cache = await caches.open(cacheName(version))
  const old = await cache.match(url)
  const script = type === 'html' && templateScript(url)
  if (old && v.files[url]?.complete && !refresh) {
    if (!script || await cache.match(script)) return
    updateFile(v.files, url, { ...v.files[url], complete: false })
  }
  if (s.online !== version) throw Error('此版本未完整缓存，无法从当前服务器补下载')
  await verify(v)
  const queue = new Set([url])
  if (script) queue.add(script)
  const staged = []
  let complete = true
  for (const resource of queue) {
    if (resource !== url && shared?.has(resource)) {
      for (const link of shared.get(resource)) queue.add(link)
      continue
    }
    try {
      const response = await network(resource)
      const blob = await response.blob()
      if (resource !== url && /text\/html/i.test(blob.type) && /\.(?:m?js|css|png|jpe?g|gif|webp|svg)($|\?)/i.test(resource)) {
        throw Error('关联资源错误返回了 HTML')
      }
      if (resource === url && type === 'pdf' && !(await blob.slice(0, 1024).text()).includes('%PDF-')) throw Error('PDF 无效')
      const html = resource === url && type === 'html'
      let links = []
      if (resource === script) links = templateImages(await blob.text(), url)
      else if (html || /text\/css/i.test(blob.type) || /\.css($|\?)/i.test(resource)) {
        links = [...dependencies(await blob.text(), resource, html)]
      }
      for (const link of links) queue.add(link)
      const etag = response.headers.get('etag')
      const modified = response.headers.get('last-modified')
      const hash = !etag && !modified
        ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))).join('-')
        : null
      staged.push({ resource, blob, etag, modified, hash, links })
    } catch (e) {
      if (e.status === 404 && decorative(resource)) {
        shared?.set(resource, [])
        continue
      }
      if (e instanceof ChallengeError || resource === url || old && v.files[url]?.complete) throw e
      complete = false
    }
  }
  await verify(v)
  if (!s.versions.includes(v)) throw Error('该版本已删除')
  for (const { resource, blob, etag, modified, hash, links } of staged.reverse()) {
    if (!s.versions.includes(v)) throw Error('该版本已删除')
    const meta = v.files[resource]
    const unchanged = meta && meta.size === blob.size &&
      (etag ? meta.etag === etag : modified ? meta.modified === modified : meta.hash === hash)
    if (!unchanged || !(await cache.match(resource))) {
      await cache.put(resource, new Response(blob))
    }
    updateFile(v.files, resource, { size: blob.size, etag, modified, hash,
      ...(resource === script ? { images: links } : {}),
      document: resource === url || !!meta?.document, complete: resource === url ? complete : meta?.complete })
    if (resource !== url) shared?.set(resource, links)
  }
  if (s.versions.includes(v)) await persist(v)
  if (!complete) throw Error('部分关联资源下载失败')
}

export function saveFile(v, path, type, refresh = false, shared) {
  const id = JSON.stringify([v.DataVersion, path])
  if (!pending.has(id)) pending.set(id, cacheFile(v, path, type, refresh, shared).finally(() => pending.delete(id)))
  return pending.get(id)
}

// HTML needs the worker to resolve relative assets against the selected version.
// A cached PDF is self-contained and can be opened before clients.claim().
export async function readerSource(path, type) {
  const v = current.value
  const url = absolute(path)
  if (!v || !s.supported) {
    if (v && s.online !== v.DataVersion) throw Error('未启用离线服务')
    return url
  }
  if (new URL(url).origin !== location.origin) throw Error('仅支持同源离线文档')
  let saveError
  if (s.autoCache) {
    try { await saveFile(v, path, type) }
    catch (e) {
      if (!s.versions.includes(v)) throw e
      saveError = e
    }
  }
  const cached = await caches.match(url, { cacheName: cacheName(v.DataVersion) })
  const online = s.online === v.DataVersion && navigator.onLine && !challengeUrl.value
  const script = cached && type === 'html' && templateScript(url)
  if (script && !(await caches.match(script, { cacheName: cacheName(v.DataVersion) }))) {
    if (v.files[url]?.complete) updateFile(v.files, url, { ...v.files[url], complete: false })
    if (online) return url
    throw Error('该版本缺少正文脚本，请在同版资料可用时重新下载')
  }
  if (cached && (v.files[url]?.complete || !online)) {
    if (navigator.serviceWorker.controller) return localUrl(v.DataVersion, url)
    if (type === 'pdf') return cached.blob()
    if (!online) return null
  } else if (saveError) {
    s.error = saveError.message
    if (!online || saveError.name !== 'QuotaExceededError') throw saveError
  }
  if (!online) throw Error('当前版本未缓存该文件，无法在线补充历史资料')
  return url
}
