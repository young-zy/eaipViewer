<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Cascader as MobileCascader, Button as MobileButton, Checkbox as MobileCheckbox } from 'tdesign-mobile-vue'
import { useCatalog, sections, documentInfo } from '@/store/catalog.js'
import { useSettingsStore } from '@/store/index.js'
import { uiText } from '@/util/uiText.js'

const visible = defineModel({ type: Boolean, required: true })
const route = useRoute()
const router = useRouter()
const catalog = useCatalog()
const settings = useSettingsStore()
const text = computed(() => uiText[settings.currentLanguage])
const names = Object.keys(sections)
const failed = computed(() => names.filter(name => catalog.status[name] === 'error'))
const header = ref(null)
// Reloading options in an open TDesign 1.17 Cascader with a value triggers
// a synthetic leaf selection. Recreate it when a section finishes loading.
const catalogKey = ref(0)
const selected = computed(() => {
  const row = catalog.data[route.name]?.index.get(route.params.id)
  if (row && (!catalog.cachedOnly || catalog.isCached(row))) return route.name + ':' + route.params.id
  return undefined
})

watch(visible, open => {
  if (open) names.forEach(name => catalog.load(name))
})

// TDesign creates the rows inside a teleported popup. Scroll only visible
// labels, leaving each row's hit area, selection icon and search markup intact.
watch([visible, header], ([open, marker], _, onCleanup) => {
  const content = marker?.closest('.t-cascader')?.querySelector('.t-cascader__content')
  if (!open || !content) return
  const animations = new Map()
  const rows = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      animations.get(target)?.cancel()
      animations.delete(target)
      if (!isIntersecting) continue
      const distance = target.scrollWidth - target.clientWidth
      if (distance <= 0) continue
      const duration = Math.max(3500, distance * 30 + 2000)
      const pause = 1000 / duration
      animations.set(target, target.animate([
        { textIndent: '0px', offset: pause },
        { textIndent: `-${distance}px`, offset: 1 - pause },
        { textIndent: `-${distance}px` },
      ], { duration, direction: 'alternate', iterations: Infinity }))
    }
  }, { root: content })

  function reset() {
    rows.disconnect()
    animations.forEach(animation => animation.cancel())
    animations.clear()
  }
  // Each level has a checked radio. Center only the file in the last column,
  // once per opening or remount, so later updates don't undo manual scrolling.
  let positioned = false
  function positionFile() {
    if (positioned || !selected.value) return
    const column = content.querySelector('.t-cascader__options:last-child')
    const row = column?.querySelector('.t-radio__icon--checked')?.closest('.t-radio')
    if (!row || !column.clientHeight) return
    const bounds = column.getBoundingClientRect()
    const item = row.getBoundingClientRect()
    if (!bounds.height || !item.height) return
    const scale = bounds.height / column.offsetHeight
    column.scrollTop += (item.top + item.height / 2 - bounds.top - bounds.height / 2) / scale
    positioned = true
  }
  function refresh() {
    positionFile()
    reset()
    content.querySelectorAll('.t-radio__title, .t-cascader__filter-result-item')
      .forEach(row => rows.observe(row))
  }
  const changes = new MutationObserver(refresh)
  changes.observe(content, { childList: true, subtree: true, characterData: true })
  const resize = new ResizeObserver(refresh)
  resize.observe(content)
  onCleanup(() => {
    changes.disconnect()
    resize.disconnect()
    reset()
  })
}, { flush: 'post' })

// A cross-origin iframe cannot install our pinch handler. Keep the teleported
// picker within the visible part of the page even after native browser zoom.
watch(visible, (open, _, onCleanup) => {
  const viewport = window.visualViewport
  if (!open || !viewport) return
  const style = document.documentElement.style
  function reset() {
    for (const key of ['left', 'bottom', 'scale', 'height']) {
      style.removeProperty('--catalog-' + key)
    }
  }
  function update() {
    if (viewport.scale <= 0 || viewport.scale === 1) return reset()
    style.setProperty('--catalog-left', viewport.offsetLeft + 'px')
    style.setProperty('--catalog-bottom', (viewport.offsetTop + viewport.height) + 'px')
    style.setProperty('--catalog-scale', String(1 / viewport.scale))
    style.setProperty('--catalog-height', viewport.height * viewport.scale + 'px')
  }
  update()
  viewport.addEventListener('resize', update)
  viewport.addEventListener('scroll', update)
  onCleanup(() => {
    viewport.removeEventListener('resize', update)
    viewport.removeEventListener('scroll', update)
    reset()
  })
})

function option(name, row) {
  const id = String(row[sections[name].key])
  const value = name + ':' + id
  const title = settings.currentLanguage === 'cn' ? row.name_cn || row.name : row.name || row.name_cn
  const dates = [row.Effective_Time, row.Out_Date].filter(Boolean).join(' – ')
  const label = [title, row.Serial, row.SeriesName, row.Subject, row.Pub_Date, dates && dates + ' UTC', row.GenerateTime]
    .filter(Boolean).join(' · ') || id
  const leaf = { value, label, text: [row.name_cn, row.name, id].join(' '), name, id }
  const file = documentInfo(row)
  if (!row.children?.length) return { ...leaf, disabled: !file }
  const children = row.children.map(child => option(name, child))
  if (file) children.unshift(leaf)
  return { label, value: 'folder:' + value, children }
}

const options = computed(() => names.map(name => {
  const rows = catalog.visibleRows(name)
  const hint = catalog.status[name] === 'error' ? text.value.failed : rows ? text.value.empty : text.value.loading
  if (!rows?.length) return { value: name, label: name + ' · ' + hint, disabled: true }
  return { value: name, label: name, children: rows.map(row => option(name, row)) }
}).filter(section => !catalog.cachedOnly || !section.disabled || catalog.status[section.value] !== 'ready'))

watch(options, () => { catalogKey.value++ })

function choose(_, path) {
  const file = path.at(-1)
  if (file?.id) router.push({ name: file.name, params: { id: file.id } })
}
</script>

<template>
  <MobileCascader
    :key="catalogKey"
    :visible="visible"
    :value="selected"
    :options="options"
    theme="tab"
    filterable
    :filter-placeholder="text.search"
    :title="text.choose"
    @change="choose"
    @close="visible = false"
  >
    <template #header>
      <div ref="header" class="file-cascader-tools">
        <MobileCheckbox v-model="catalog.cachedOnly" borderless :block="false">
          {{ text.cachedOnly }}
        </MobileCheckbox>
        <span v-if="!options.length">{{ text.empty }}</span>
        <MobileButton
          v-if="failed.length"
          variant="text"
          theme="primary"
          @click="failed.forEach(name => catalog.load(name))"
        >
          {{ text.retry }} · {{ failed.join(', ') }}
        </MobileButton>
      </div>
    </template>
  </MobileCascader>
</template>

<style>
@media (width < 768px), (pointer: coarse) {
  .t-popup--bottom:has(.t-cascader) {
    left: var(--catalog-left, 0px);
    right: auto;
    bottom: calc(100% - var(--catalog-bottom, 100%));
    transform-origin: bottom left;
    scale: var(--catalog-scale, 1);
  }
  .t-cascader {
    --td-cascader-content-height: min(75dvh, var(--catalog-height, 100dvh) - 140px);
    padding-bottom: env(safe-area-inset-bottom);
  }
  .file-cascader-tools {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 16px;
    padding: 0 16px 12px;
  }
  .t-cascader:has(.file-cascader-tools) * {
    scrollbar-width: none;
  }
  .t-cascader:has(.file-cascader-tools) *::-webkit-scrollbar {
    display: none;
  }
  .t-cascader .t-radio__content { min-width: 0; }
  .t-cascader .t-radio__title, .t-cascader__filter-result-item {
    display: block;
    white-space: nowrap;
    overflow: hidden;
  }
  .t-cascader .t-tabs__item {
    --label-width: calc(48vw - 32px);
    padding-inline: 16px;
  }
  .t-cascader .t-tabs__item .t-badge {
    max-width: var(--label-width);
    overflow: hidden;
  }
  .t-cascader .t-tabs__item-inner {
    width: max-content;
    animation: catalog-label-scroll 7s linear infinite alternate;
  }
  @keyframes catalog-label-scroll {
    0%, 15% { transform: translateX(0); }
    85%, 100% { transform: translateX(min(0px, var(--label-width) - 100%)); }
  }
  @media (prefers-reduced-motion: reduce) {
    .t-cascader .t-radio__title, .t-cascader__filter-result-item {
      white-space: normal;
      overflow-wrap: anywhere;
      text-indent: 0 !important;
    }
    .t-cascader .t-tabs__item-inner { animation: none; }
    .t-cascader .t-tabs__item .t-badge { overflow-x: auto; }
  }
}
</style>
