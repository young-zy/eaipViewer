<script setup>
import TurnstileCheck from './TurnstileCheck.vue'
import { computed, ref, watch, shallowRef, shallowReactive } from 'vue'
import { Button, Checkbox, Dialog, Empty, Input, Switch, Tag } from 'tdesign-vue-next'
import {
  Button as MobileButton, Checkbox as MobileCheckbox, Dialog as MobileDialog,
  Empty as MobileEmpty, Popup as MobilePopup, Search as MobileSearch, Switch as MobileSwitch, Tag as MobileTag,
} from 'tdesign-mobile-vue'
import OfflineTree from './OfflineTree.vue'
import { ChevronRightIcon, FolderIcon, FilePdfIcon, Html5Icon, SearchIcon, DownloadIcon } from 'tdesign-icons-vue-next'
import { uniqueFiles } from '@/offline/fileTree.js'
import { fileIndex, indexedSections, countsFor, changeSelection } from '@/offline/treeIndex.js'
import { sections, documentInfo } from '@/store/catalog.js'
import { library as s, status, check, select, remove, rowsFor, saveFile, newer, dueWithoutUpdate, setAutoCache } from '@/offline/library.js'
import { validity, beijing, notice } from '@/offline/version.js'
import { absolute, challengeUrl, ChallengeError } from '@/offline/storage.js'

const props = defineProps({ mobile: Boolean })
const buttonSize = computed(() => props.mobile ? 'small' : 'medium')
const UiButton = computed(() => props.mobile ? MobileButton : Button)
const UiCheckbox = computed(() => props.mobile ? MobileCheckbox : Checkbox)
const UiTag = computed(() => props.mobile ? MobileTag : Tag)
const UiEmpty = computed(() => props.mobile ? MobileEmpty : Empty)
const checkboxProps = computed(() => props.mobile ? { block: false, borderless: true } : {})
const confirmation = shallowRef(null)
function ask(title, message, action) {
  confirmation.value = { title, message, action }
}
function confirmAction() {
  const request = confirmation.value
  confirmation.value = null
  request?.action()
}
const chosen = ref([])
const selectedFiles = shallowReactive(new Map())
const noSelection = new Map()
const expanded = ref(new Set())
const cachedOnly = ref(false)
const filter = ref('')
const progress = ref('')
const paused = shallowRef(null)
const sitekey = import.meta.env.VITE_TURNSTILE_SITE_KEY
const verified = ref(false)
const stillBlocked = ref(false)
let awaitingVerification = false
watch(challengeUrl, (url, _, onCleanup) => {
  verified.value = stillBlocked.value = false
  awaitingVerification = false
  if (!url) return
  const retryOnReturn = () => {
    if (!awaitingVerification || document.hidden || locked.value) return
    awaitingVerification = false
    resume()
  }
  window.addEventListener('focus', retryOnReturn)
  document.addEventListener('visibilitychange', retryOnReturn)
  onCleanup(() => {
    window.removeEventListener('focus', retryOnReturn)
    document.removeEventListener('visibilitychange', retryOnReturn)
  })
}, { immediate: true })
const verificationLink = computed(() => {
  if (!challengeUrl.value) return ''
  const url = new URL(challengeUrl.value)
  url.searchParams.set('eaip-verify', '1')
  return url.href
})
const locked = computed(() => !!s.busy || s.checking)
watch([verified, locked], async ([passed, busy]) => {
  if (!passed || busy) return
  verified.value = false
  awaitingVerification = false
  await resume()
  if (challengeUrl.value) stillBlocked.value = true
})
const bytes = v => fileIndex(v.files).stats.bytes
const size = n => n < 1048576 ? Math.ceil(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
const expired = v => validity(v, s.now) === '已到截止日期'
const online = computed(() => s.versions.find(v => v.DataVersion === s.online))
const start = v => {
  const time = beijing(v.EffectiveDate, true)
  return Number.isFinite(time) ? new Date(time + 28800000).toISOString().slice(0, 16).replace('T', ' ') : '未知'
}
watch(() => s.open, open => {
  if (open) {
    if (!expanded.value.size && s.selected) expanded.value.add(s.selected)
  } else {
    chosen.value = []
    clearSelection()
    confirmation.value = null
  }
}, { immediate: true })

function clearSelection(version = online.value) {
  if (version) changeSelection(version, selectedFiles, selectedFiles.values(), false)
  else selectedFiles.clear()
}
watch(online, (_, previous) => clearSelection(previous))

// Make unopened sections selectable without first downloading their documents.
watch([() => s.open, online, challengeUrl], async ([open, version, challenge], _, onCleanup) => {
  if (!open || challenge || !version || !s.supported) return
  let cancelled = false
  onCleanup(() => { cancelled = true })
  for (const { file } of Object.values(sections)) {
    if (cancelled || s.busy || challengeUrl.value) return
    if (version.catalogs[file]) continue
    try { await rowsFor(file, version) }
    catch (error) {
      if (!cancelled) s.error = file + ' 目录加载失败：' + error.message
    }
  }
}, { immediate: true })

const query = ref('')
watch(filter, (value, _, cleanup) => {
  const term = value.trim().toLowerCase()
  if (!term) { query.value = ''; return }
  const timer = setTimeout(() => { query.value = term }, 200)
  cleanup(() => clearTimeout(timer))
})
const searching = computed(() => !!query.value || cachedOnly.value)
const collapsed = ref(new Set())
watch([query, cachedOnly], () => {
  collapsed.value.clear()
  chosen.value = []
})
function isOpen(key) {
  return searching.value ? !collapsed.value.has(key) : expanded.value.has(key)
}
function toggle(key) {
  const keys = searching.value ? collapsed.value : expanded.value
  if (keys.has(key)) keys.delete(key)
  else keys.add(key)
}

const tree = computed(() => {
  if (!s.open) return []
  return s.versions.map(v => {
    const id = v.DataVersion
    const term = id.toLowerCase().includes(query.value) ? '' : query.value
    const selection = id === s.online ? selectedFiles : noSelection
    const children = searching.value || isOpen(id)
      ? indexedSections(v, documentInfo, absolute, term, cachedOnly.value, selection)
      : []
    return { id, v, children, stats: fileIndex(v.files).stats, isOpen: key => isOpen(id + '/' + key) }
  }).filter(root => !searching.value || root.children.length ||
    (!cachedOnly.value && root.id.toLowerCase().includes(query.value)))
})

function checkedState(version, node) {
  const count = node.path ? Number(selectedFiles.has(node.path)) : countsFor(version, node)?.selected || 0
  return { checked: count > 0 && count === node.items.length, indeterminate: count > 0 && count < node.items.length }
}

function chooseVersion(id, checked) {
  chosen.value = checked ? [...chosen.value, id] : chosen.value.filter(item => item !== id)
}

function downloadAll(v) {
  if (!bytes(v)) return download(v)
  ask('下载全部', '将重新获取该版本的全部文件并校验，已缓存 ' + size(bytes(v)) + '。继续下载？',
    () => download(v))
}

async function resume() {
  if (locked.value) return
  await check(true)
  if (challengeUrl.value || !paused.value) return
  const job = paused.value
  paused.value = null
  if (s.online !== job.version || !online.value) {
    progress.value = '资料版本已变化，原下载任务已停止。请重新选择资料。'
    return
  }
  await download(online.value, job.items, job.batch)
}

async function download(v, items, batch = false) {
  if (locked.value || challengeUrl.value || s.online !== v.DataVersion) return
  s.busy = v.DataVersion
  s.error = progress.value = ''
  let cursor = 0
  try {
    if (!items) {
      const rows = []
      for (const section of Object.values(sections)) {
        progress.value = '读取目录 ' + section.file
        const catalog = await rowsFor(section.file, v)
        for (const row of catalog) {
          const doc = documentInfo(row)
          if (doc) for (const path of [doc.path, doc.enPath]) rows.push({ path, type: doc.type })
        }
      }
      items = uniqueFiles(rows)
    }
    let failed = 0
    let lastProgress = -Infinity
    for (const [i, item] of items.entries()) {
      cursor = i
      if (performance.now() - lastProgress >= 200) {
        progress.value = '下载 ' + (i + 1) + ' / ' + items.length
        lastProgress = performance.now()
      }
      try {
        await saveFile(v, item.path, item.type, true)
        if (batch) changeSelection(v, selectedFiles, [item], false)
      }
      catch (error) {
        if (error instanceof ChallengeError) throw error
        failed++
        s.error = error.message
        if (!s.online || !navigator.onLine) throw error
      }
    }
    progress.value = '下载完成 ' + (items.length - failed) + ' 个，失败 ' + failed + ' 个'
  } catch (e) {
    if (e instanceof ChallengeError) {
      paused.value = { version: v.DataVersion, items: items?.slice(cursor), batch }
      progress.value = '下载已暂停，已完成的文件将保留。'
    } else {
      s.error = e.message
      progress.value = '下载中断'
    }
  }
  finally { s.busy = '' }
}

function erase() {
  const versions = s.versions.filter(v => chosen.value.includes(v.DataVersion))
  const count = versions.reduce((n, v) => n + Object.keys(v.files).length, 0)
  const total = versions.reduce((n, v) => n + bytes(v), 0)
  const warning = chosen.value.includes(s.selected) ? '当前资料将关闭，并切换到剩余版本。' : ''
  const ids = [...chosen.value]
  ask('删除所选版本', '删除 ' + ids.join('、') + '？共 ' + count + ' 个文件，预计释放 ' + size(total) + '。' + warning,
    () => eraseConfirmed(ids))
}

async function eraseConfirmed(ids) {
  try {
    await remove(ids)
    if (ids.includes(paused.value?.version)) paused.value = null
    chosen.value = []
    expanded.value.clear()
    progress.value = ''
  } catch (e) { s.error = e.message }
}
</script>

<template>
  <component :is="mobile ? MobilePopup : Dialog" :visible="s.open"
             v-bind="mobile ? { placement: 'bottom', zIndex: 3000 } : {
               width: 'min(880px, 95vw)', header: false, footer: false, closeBtn: false,
               placement: 'center', closeOnEscKeydown: !confirmation,
             }"
             aria-label="离线管理" @close="s.open = false" @visible-change="s.open = $event">
    <div class="manager" :class="{ compact: mobile }">
      <header>
        <strong>离线管理</strong>
        <UiButton :size="buttonSize" theme="default" :loading="s.checking" :disabled="locked || !!challengeUrl" @click="check()">{{ s.checking ? '检查中…' : '检查更新' }}</UiButton>
        <UiButton :size="buttonSize" theme="default" @click="s.open = false">关闭</UiButton>
      </header>
      <div v-if="challengeUrl" class="verification" role="alert">
        <b>需要完成 Cloudflare 安全验证</b>
        <div v-if="stillBlocked">验证后仍无法获取资料，请尝试新窗口验证。</div>
        <TurnstileCheck v-else-if="sitekey && s.open" :sitekey="sitekey" @verified="verified = true">
          <template #retry="{ retry }">
            <UiButton :size="buttonSize" theme="primary" variant="text" @click="retry">重新验证</UiButton>
          </template>
        </TurnstileCheck>
        <div v-else>请在新窗口完成验证，返回后将自动重试。</div>
        <div class="actions">
          <a :href="verificationLink" target="_blank" rel="noopener noreferrer" @click="awaitingVerification = true">新窗口验证 ↗</a>
          <UiButton :size="buttonSize" theme="primary" :disabled="locked" @click="resume">
            {{ paused ? '验证后继续下载' : '验证后重试' }}
          </UiButton>
          <UiButton :size="buttonSize" theme="default" @click="s.open = false">稍后验证</UiButton>
        </div>
      </div>
      <section aria-live="polite">
        <div class="summary">
          <span>阅读版本 <b>{{ s.selected || '无' }}</b></span>
          <span>线上版本 <b>{{ s.online || '未确认' }}</b></span>
          <small v-if="s.checked">上次检查成功 {{ new Date(s.checked).toLocaleString() }}</small>
        </div>
        <div v-if="status" class="notice"><span :class="{ 'version-due': dueWithoutUpdate() }">{{ status }}。</span>可继续查阅本地资料。</div>
        <div class="summary auto-cache">
          <span>访问时自动缓存</span>
          <component :is="mobile ? MobileSwitch : Switch" aria-label="访问时自动缓存"
                     :value="s.autoCache" :loading="s.savingPreference" :disabled="!s.supported || s.savingPreference"
                     @change="setAutoCache" />
          <small v-if="s.savingPreference">正在保存设置…</small>
          <small v-else>{{ s.autoCache ? '打开 PDF 或 HTML 时自动保存到本地' : '仅手动下载，已缓存的文件仍可离线阅读' }}</small>
        </div>
        <div v-if="online && newer && !challengeUrl" class="summary">
          新版生效时间 {{ start(online) }}（北京时间）
          <UiButton :size="buttonSize" theme="primary" :disabled="locked || !s.supported" @click="downloadAll(online)">下载新版本</UiButton>
        </div>
        <div v-if="!s.supported">离线下载需使用同源资料，并在支持本地存储和 Service Worker 的 HTTPS、localhost 或 127.0.0.1 环境下运行。</div>
        <div v-if="s.error" class="warning">{{ s.error }}</div>
        <div>{{ progress }}</div>
      </section>
      <div class="tools">
        <b>本地版本与文件</b>
        <MobileSearch v-if="mobile" v-model="filter" class="search" clearable placeholder="搜索版本、机场、目录或文件" />
        <Input v-else v-model="filter" class="search" clearable placeholder="搜索版本、机场、目录或文件">
          <template #prefixIcon><SearchIcon /></template>
        </Input>
        <UiCheckbox v-model="cachedOnly" v-bind="checkboxProps">仅展示已下载</UiCheckbox>
        <UiButton :size="buttonSize" theme="primary" variant="text" @click="searching ? collapsed = new Set(tree.map(r => r.id)) : expanded.clear()">全部收起</UiButton>
      </div>
      <div class="browser">
        <UiEmpty v-if="!tree.length" :description="searching ? '未找到匹配的资料' : '暂无本地版本，请联网检查更新。'" />
        <article v-for="root in tree" :key="root.id">
          <div class="version">
            <UiCheckbox v-bind="checkboxProps" :checked="chosen.includes(root.id)"
                        :disabled="!!selectedFiles.size || locked" title="选择要删除的版本"
                        :aria-label="'选择版本 ' + root.id" @change="chooseVersion(root.id, $event)" />
            <UiButton :size="buttonSize" variant="text" theme="default" class="branch" :aria-expanded="isOpen(root.id)" @click="toggle(root.id)">
              <ChevronRightIcon class="arrow" />
              <strong>{{ root.id }}</strong>
              <UiTag v-if="s.selected === root.id" theme="primary" variant="light" size="small">当前阅读</UiTag>
            </UiButton>
            <span class="stats">{{ root.stats.count }} 份文档 · {{ size(root.stats.bytes) }}</span>
            <div class="actions">
              <UiButton :size="buttonSize" theme="default" v-if="s.selected !== root.id" :disabled="locked" @click="select(root.id)">切换使用</UiButton>
              <UiButton :size="buttonSize" theme="default" v-if="s.online === root.id" :disabled="locked || !s.supported || !!challengeUrl" @click="downloadAll(root.v)">下载全部</UiButton>
            </div>
            <div class="dates">
              <span :class="dueWithoutUpdate(root.v) ? 'version-due' : { warning: expired(root.v) }">{{ notice(root.v, s.online, s.now) }}</span>
              <small>{{ start(root.v) }} 至 {{ root.v.Deadline || '未知' }}（北京时间）</small>
            </div>
          </div>
          <template v-if="isOpen(root.id)">
            <UiEmpty v-if="!root.children.length" description="暂无本地目录" />
            <OfflineTree v-else :mobile="mobile" :nodes="root.children"
                         :is-open="root.isOpen"
                         @toggle="toggle(root.id + '/' + $event)">
              <template #default="{ node }">
                <span v-if="root.id === s.online" class="check" @click.stop>
                  <UiCheckbox v-bind="{ ...checkboxProps, ...checkedState(root.v, node) }"
                              :aria-label="'选择下载 ' + node.title + ' ' + (node.language || '')"
                              :disabled="locked || !s.supported || !node.items.length || !!chosen.length"
                              @change="changeSelection(root.v, selectedFiles, node.items, $event)" />
                </span>
                <FolderIcon v-if="!node.path" class="folder" />
                <FilePdfIcon v-else-if="node.type === 'pdf'" class="warning" />
                <Html5Icon v-else class="html" />
                <div class="filename" :title="node.path || node.title">
                  {{ node.title }} <small>{{ node.language }}</small>
                  <small v-if="node.path" class="path">{{ node.path }}</small>
                </div>
                <small v-if="!node.path" title="已完整缓存 / 文件总数">{{ countsFor(root.v, node)?.complete }} / {{ node.items.length }}</small>
                <small v-else :class="{ done: root.v.files[node.url]?.complete, warning: root.v.files[node.url] && !root.v.files[node.url].complete }">
                  {{ root.v.files[node.url]?.complete ? '已缓存' : root.v.files[node.url] ? '部分缓存' : '未缓存' }}
                </small>
                <span v-if="root.id === s.online" @click.stop>
                  <UiButton :size="buttonSize" variant="text" theme="primary" shape="square"
                          :disabled="locked || !s.supported || !!challengeUrl || !node.items.length"
                          :title="node.path ? '下载或重新校验文件' : '下载当前列表中的 ' + node.items.length + ' 个文件'"
                          :aria-label="'下载 ' + node.title" @click="download(root.v, node.items)">
                    <template #icon><DownloadIcon /></template>
                  </UiButton>
                </span>
              </template>
            </OfflineTree>
          </template>
        </article>
      </div>
      <footer v-if="selectedFiles.size">
        <span>已选 {{ selectedFiles.size }} 个文件</span>
        <UiButton :size="buttonSize" theme="default" :disabled="locked" @click="clearSelection()">清空选择</UiButton>
        <UiButton :size="buttonSize" theme="primary" :disabled="locked || !online || !!challengeUrl" @click="download(online, [...selectedFiles.values()], true)">下载所选</UiButton>
      </footer>
      <footer v-else>
        <UiButton :size="buttonSize" theme="default" :disabled="!tree.length" @click="chosen = tree.every(r => chosen.includes(r.id)) ? [] : tree.map(r => r.id)">全选 / 取消</UiButton>
        <UiButton :size="buttonSize" theme="default" @click="chosen = tree.filter(r => expired(r.v)).map(r => r.id)">选择已到期版本</UiButton>
        <UiButton :size="buttonSize" theme="danger" variant="outline" :disabled="locked || !chosen.length" @click="erase">删除所选版本 ({{ chosen.length }})</UiButton>
      </footer>
    </div>
  </component>
  <component :is="mobile ? MobileDialog : Dialog" v-if="confirmation"
             :visible="true" :z-index="4000"
             v-bind="mobile ? { title: confirmation.title, content: confirmation.message }
                            : { header: confirmation.title, body: confirmation.message, placement: 'center' }"
             confirm-btn="确认" cancel-btn="取消"
             @confirm="confirmAction" @cancel="confirmation = null" @close="confirmation = null" />
</template>

<style scoped>
.manager {
  display: flex;
  flex-direction: column;
  height: min(740px, calc(100dvh - 150px));
  color: var(--td-text-color-primary);
  font: 14px/1.5 system-ui;
  overflow-wrap: anywhere;
  --line: var(--td-component-border, var(--td-component-stroke));
}
header, footer, .summary, .tools, .actions, .dates {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
header, footer, section, .tools { padding: 12px 0; border-bottom: 1px solid var(--line); }
header { padding-top: 0; }
header strong { font-size: 18px; margin-right: auto; }
footer { border-top: 1px solid var(--line); border-bottom: 0; padding-bottom: 0; }
footer > :last-child, .summary small { margin-left: auto; }
section { max-height: 25dvh; overflow: auto; flex-shrink: 0; }
.summary { gap: 4px 18px; }
.summary.auto-cache { gap: 4px 10px; margin: 8px 0; }
.verification { padding: 10px; background: var(--td-warning-color-light); border-radius: 6px; overflow: auto; flex-shrink: 0; max-height: 55dvh; }
.verification .actions { margin-top: 8px; }
.verification a { color: var(--td-brand-color); }
.notice { margin: 5px 0; }
.search { flex: 1; min-width: 180px; }
.browser { flex: 1; overflow: auto; overscroll-behavior: contain; }
.version {
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; align-items: center;
  gap: 4px 10px; padding: 10px 12px; background: var(--td-bg-color-secondarycontainer);
  border-bottom: 1px solid var(--line);
}
.dates { grid-column: 2 / -1; font-size: 12px; }
.stats, small, .dates { color: var(--td-text-color-secondary); font-size: 12px; }
.branch { justify-self: start; padding: 0; }
.branch strong { margin: 0 6px; }
.arrow { transition: transform .15s; }
[aria-expanded=true] .arrow { transform: rotate(90deg); }
.check { display: inline-flex; flex: none; }
.filename, .path { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.filename { flex: 1; min-width: 0; line-height: 18px; }
.path { display: block; }
.folder { color: var(--td-warning-color); }
.warning { color: var(--td-error-color); }
.html { color: var(--td-brand-color); }
.done { color: var(--td-success-color); }
.compact {
  height: 93dvh; width: 100vw; box-sizing: border-box; font-size: 13px;
  padding: 0 12px env(safe-area-inset-bottom);
  --td-checkbox-icon-size: 18px;
  --td-checkbox-bg-color: transparent;
}
.compact :deep(.t-checkbox) { margin: 0; padding: 0; }
.compact :deep(.t-checkbox__icon-left) { margin-right: 4px; }
.compact header, .compact footer, .compact .tools, .compact section { padding: 8px 0; }
.compact .summary small { margin: 0; }
.compact .tools { justify-content: space-between; }
.compact .tools :deep(.t-checkbox) { align-items: center; }
.compact .search { order: 1; flex-basis: 100%; padding: 0; }
.compact .version { grid-template-columns: auto 1fr auto; }
.compact .branch { grid-column: 2 / -1; }
.compact .stats { grid-column: 2; }
.compact .dates { gap: 2px; }
.compact footer { gap: 4px; }
.compact footer :deep(.t-button) { font-size: 12px; padding: 0 5px; }
</style>
