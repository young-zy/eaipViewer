<script setup>
import { defineAsyncComponent, onBeforeUnmount, ref, shallowRef, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { useContentStore } from '@/store/index.js'
import { documentInfo, useCatalog } from '@/store/catalog.js'
import VersionManager from '@/components/VersionManager.vue'
import AppUpdateDialog from '@/components/AppUpdateDialog.vue'
import { library, current, init, check, tick } from '@/offline/library.js'
import { challengeUrl, reportChallenge } from '@/offline/storage.js'
import { mobileQuery } from '@/util/viewport.js'

const DesktopLayout = defineAsyncComponent(() => import('@/layout/index.vue'))
const MobileLayout = defineAsyncComponent(() => import('@/layout/MobileLayout.vue'))
const media = window.matchMedia(mobileQuery)
const mobile = ref(media.matches)
const resize = () => { mobile.value = media.matches }
media.addEventListener('change', resize)
onBeforeUnmount(() => media.removeEventListener('change', resize))

const production = import.meta.env.PROD
const registration = shallowRef(null)
async function register(build = __EAIP_BUILD_ID__) {
  const script = new URL('./offline-worker.js', document.baseURI)
  if (production) script.searchParams.set('v', build)
  try {
    registration.value = await navigator.serviceWorker.register(script.href, { updateViaCache: 'none' })
  } catch (error) {
    // Registration hides the response headers. Probe only on failure.
    if (navigator.onLine && !challengeUrl.value) {
      try {
        const response = await fetch(script, { cache: 'no-store', signal: AbortSignal.timeout(10000) })
        if (response.headers.get('cf-mitigated') === 'challenge') reportChallenge(script.href)
      } catch (probeError) {
        console.warn(probeError)
      }
    }
    console.warn(error)
  }
}
if (navigator.serviceWorker) {
  const onMessage = ({ data }) => {
    if (data?.type === 'eaip-challenge') reportChallenge(data.url)
  }
  navigator.serviceWorker.addEventListener('message', onMessage)
  onBeforeUnmount(() => navigator.serviceWorker.removeEventListener('message', onMessage))
  register()
  const reconnect = () => {
    if (!navigator.serviceWorker.controller && !challengeUrl.value) register()
  }
  window.addEventListener('online', reconnect)
  onBeforeUnmount(() => window.removeEventListener('online', reconnect))
  watch(challengeUrl, url => { if (!url) register() })
}
init()
const timer = setInterval(tick, 15000)
const offline = () => { library.online = ''; tick() }
const resume = () => {
  if (!document.hidden && Date.now() - library.checked > 1800000) check()
  else tick()
}
window.addEventListener('online', check)
window.addEventListener('offline', offline)
document.addEventListener('visibilitychange', resume)
onBeforeUnmount(() => {
  clearInterval(timer)
  window.removeEventListener('online', check)
  window.removeEventListener('offline', offline)
  document.removeEventListener('visibilitychange', resume)
})

const route = useRoute()
const catalog = useCatalog()
const content = useContentStore()
watch(challengeUrl, url => {
  if (!url && library.ready && route.name) {
    catalog.reset()
    catalog.load(route.name)
  }
})
watch(() => library.selected, () => catalog.reset(), { flush: 'sync' })
watch(() => [route.name, route.params.id, mobile.value, library.ready, library.selected], ([name, id, small]) => {
  if (library.ready && name && (id || !small)) catalog.load(name)
}, { immediate: true })

watchEffect(() => {
  const file = route.params.id && documentInfo(catalog.data[route.name]?.index.get(route.params.id))
  if (file) content.setContent(file.path, file.enPath, file.type, file.name, file.enName)
  else content.setContent('')
})

</script>

<template>
  <AppUpdateDialog
    v-if="registration && production"
    :registration="registration"
    :mobile="mobile"
    @update="register"
  />
  <VersionManager :mobile="mobile" />
  <template v-if="library.ready">
    <MobileLayout
      v-if="mobile"
      :key="`mobile-${library.selected}`"
      :customer-info="current"
    />
    <DesktopLayout
      v-else
      :key="`desktop-${library.selected}`"
      class="layout"
      :customer-info="current"
    />
  </template>
</template>

<style scoped>
.layout {
  height: 100vh;
  width: 100vw;
}
</style>
