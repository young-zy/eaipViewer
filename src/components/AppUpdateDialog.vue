<script setup>
import { computed, ref, watch } from 'vue'
import { Dialog } from 'tdesign-vue-next'
import { Dialog as MobileDialog } from 'tdesign-mobile-vue'
import { useSettingsStore } from '@/store/index.js'
import { library } from '@/offline/library.js'
import { challengeUrl } from '@/offline/storage.js'

const props = defineProps({ registration: Object, mobile: Boolean })
const settings = useSettingsStore()
const english = computed(() => settings.currentLanguage === 'en')
const available = ref(0)
const dismissed = ref(0)
const visible = computed(() => available.value > dismissed.value && !library.busy &&
  !library.open && !challengeUrl.value && library.ready)
const title = computed(() => english.value ? 'Website update available' : '网站有新版本')
const message = computed(() => english.value
  ? 'Refresh to use the new version. Your downloaded documents will be kept.'
  : '刷新页面即可使用新版网站，已下载的资料会保留。')

let activating = false
function refresh() {
  if (!visible.value || activating) return
  const waiting = props.registration.waiting
  if (!waiting) return location.reload()
  activating = true
  waiting.postMessage({ type: 'eaip-activate', id: available.value })
  // A superseded worker may disappear without sending controllerchange.
  setTimeout(() => location.reload(), 5000)
}

watch(() => props.registration, (registration, _, onCleanup) => {
  const events = new AbortController()
  const options = { signal: events.signal }
  const sw = navigator.serviceWorker
  function inspect(worker) {
    worker?.postMessage({ type: 'eaip-build-query' })
  }
  function installing() {
    const worker = registration.installing
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') inspect(worker)
    }, options)
  }
  sw.addEventListener('message', ({ data, source }) => {
    if (data?.type !== 'eaip-build' || !Number.isSafeInteger(data.id)) return
    if (source !== registration.waiting && source !== sw.controller) return
    if (data.id > __EAIP_BUILD_ID__) available.value = data.id
  }, options)
  sw.addEventListener('controllerchange', () => {
    if (activating) location.reload()
    else inspect(sw.controller)
  }, options)
  registration.addEventListener('updatefound', installing, options)
  installing()
  inspect(registration.waiting)
  inspect(sw.controller)

  let lastCheck = Date.now()
  function check() {
    if (document.hidden || !navigator.onLine || challengeUrl.value || registration.installing) return
    if (Date.now() - lastCheck < 60000) return
    lastCheck = Date.now()
    registration.update().catch(error => console.warn('Website update check failed', error))
  }
  const timer = setInterval(check, 30 * 60 * 1000)
  document.addEventListener('visibilitychange', check, options)
  window.addEventListener('online', check, options)
  onCleanup(() => {
    clearInterval(timer)
    events.abort()
  })
}, { immediate: true })
</script>

<template>
  <component
    :is="mobile ? MobileDialog : Dialog"
    v-if="visible"
    :visible="true"
    :z-index="4000"
    v-bind="mobile ? { title, content: message } : { header: title, body: message, placement: 'center' }"
    :confirm-btn="english ? 'Refresh now' : '立即刷新'"
    :cancel-btn="english ? 'Not now' : '暂不刷新'"
    @confirm="refresh"
    @cancel="dismissed = available"
    @close="dismissed = available"
  />
</template>
