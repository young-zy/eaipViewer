<script setup>
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Cascader as MobileCascader, Button as MobileButton } from 'tdesign-mobile-vue'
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
// Reloading options in an open TDesign 1.17 Cascader with a value triggers
// a synthetic leaf selection. Recreate it when a section finishes loading.
const catalogKey = computed(() => names.map(name => catalog.status[name]).join('-'))
const selected = computed(() => catalog.data[route.name]?.index.has(route.params.id) ? route.name + ':' + route.params.id : undefined)

watch(visible, open => {
  if (open) names.forEach(name => catalog.load(name))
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
  const rows = catalog.data[name]?.rows
  const hint = catalog.status[name] === 'error' ? text.value.failed : rows ? text.value.empty : text.value.loading
  if (!rows?.length) return { value: name, label: name + ' · ' + hint, disabled: true }
  return { value: name, label: name, children: rows.map(row => option(name, row)) }
}))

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
      <MobileButton
        v-if="failed.length"
        variant="text"
        theme="primary"
        @click="failed.forEach(name => catalog.load(name))"
      >
        {{ text.retry }} · {{ failed.join(', ') }}
      </MobileButton>
    </template>
  </MobileCascader>
</template>

<style>
@media (width < 768px), (pointer: coarse) {
  .t-cascader {
    --td-cascader-content-height: min(75dvh, 100dvh - 140px);
    padding-bottom: env(safe-area-inset-bottom);
  }
  .t-cascader .t-radio__label, .t-cascader__filter-result-item { white-space: normal; overflow-wrap: anywhere; }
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
    .t-cascader .t-tabs__item-inner { animation: none; }
    .t-cascader .t-tabs__item .t-badge { overflow-x: auto; }
  }
}
</style>
