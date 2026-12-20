<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Dialog } from 'tdesign-vue-next'
import { Dialog as MobileDialog } from 'tdesign-mobile-vue'
import { useSettingsStore } from '@/store/index.js'
import { library } from '@/offline/library.js'
import { challengeUrl } from '@/offline/storage.js'

const props = defineProps({
  registration: { type: Object, required: true },
  mobile: Boolean,
})
const emit = defineEmits(['update'])
const settings = useSettingsStore()
const english = computed(() => settings.currentLanguage === 'en')
const activeBuild = ref(0)
const waitingBuild = ref(0)
// Network-first navigation can load the new page before the new worker takes control.
const available = computed(() => {
  if (waitingBuild.value >= __EAIP_BUILD_ID__ && waitingBuild.value > activeBuild.value) return waitingBuild.value
  return activeBuild.value > __EAIP_BUILD_ID__ ? activeBuild.value : 0
})
const dismissed = ref(0)
const visible = computed(() => available.value > dismissed.value && !library.busy &&
  !library.open && !challengeUrl.value && library.ready)
const title = computed(() => english.value ? 'Website update available' : '网站有新版本')
const timeout = ref(false)
const message = computed(() => timeout.value
  ? (english.value ? 'Update not activated. Please retry.' : '新版尚未接管页面，请稍后重试。')
  : english.value
  ? 'Refresh to use the new version. Your downloaded documents will be kept.'
  : '刷新页面即可使用新版网站，已下载的资料会保留。')

const activating = ref(0)
let activationTimer
function stopActivation() {
  clearTimeout(activationTimer)
  activating.value = 0
}
onBeforeUnmount(stopActivation)
function refresh() {
  if (!visible.value || activating.value) return
  const waiting = props.registration.waiting
  activating.value = available.value
  timeout.value = false
  activationTimer = setTimeout(() => {
    stopActivation()
    timeout.value = true
  }, 10000)
  if (waiting && waitingBuild.value === activating.value) waiting.postMessage({ type: 'eaip-activate', id: activating.value })
  else navigator.serviceWorker.controller?.postMessage({ type: 'eaip-build-query' })
}
function dismiss() {
  stopActivation()
  dismissed.value = available.value
}

watch(() => props.registration, (registration, _, onCleanup) => {
  const events = new AbortController()
  const options = { signal: events.signal }
  const sw = navigator.serviceWorker
  function inspect(worker) {
    if (worker?.state === 'redundant') return
    worker?.postMessage({ type: 'eaip-build-query', pageBuild: worker === sw.controller ? __EAIP_BUILD_ID__ : undefined })
  }
  function inspectWaiting() {
    if (!registration.waiting) waitingBuild.value = 0
    else if (registration.active) inspect(registration.waiting)
  }
  function installing() {
    const worker = registration.installing
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' || worker.state === 'redundant') inspectWaiting()
    }, options)
  }
  sw.addEventListener('message', ({ data, source }) => {
    if (data?.type !== 'eaip-build' || !Number.isSafeInteger(data.id)) return
    if (source === registration.waiting && registration.active) {
      waitingBuild.value = data.id
      return
    }
    if (source !== sw.controller) return
    activeBuild.value = data.id
    if (activating.value === data.id) {
      stopActivation()
      if (!library.busy && !library.open && !challengeUrl.value) location.reload()
    }
  }, options)
  sw.addEventListener('controllerchange', () => {
    inspectWaiting()
    inspect(sw.controller)
  }, options)
  registration.addEventListener('updatefound', installing, options)
  installing()
  inspectWaiting()
  inspect(sw.controller)

  let lastCheck = Date.now()
  async function check() {
    if (document.hidden) return
    inspectWaiting()
    if (!navigator.onLine || challengeUrl.value || registration.installing) return
    if (Date.now() - lastCheck < 60000) return
    lastCheck = Date.now()
    try {
      // Discover the deployed build independently of the old worker's versioned URL.
      const url = new URL('index.html', registration.scope)
      url.searchParams.set('check', lastCheck)
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) })
      if (!response.ok || response.headers.get('cf-mitigated') === 'challenge') return
      const id = Number((await response.text()).match(/<html\b[^>]*\bdata-build="(\d+)"/i)?.[1])
      if (!events.signal.aborted && Number.isSafeInteger(id) && id > Math.max(__EAIP_BUILD_ID__, available.value)) {
        emit('update', id)
      }
    } catch (error) {
      console.warn('Website update check failed', error)
    }
  }
  const timer = setInterval(check, 30 * 60 * 1000)
  window.addEventListener('focus', inspectWaiting, options)
  window.addEventListener('pageshow', inspectWaiting, options)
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
    @cancel="dismiss"
    @close="dismiss"
  />
</template>
