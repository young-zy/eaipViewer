<script setup>
import { defineAsyncComponent, onBeforeUnmount, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { useContentStore } from '@/store/index.js'
import { documentInfo, useCatalog } from '@/store/catalog.js'
import { mobileQuery } from '@/util/viewport.js'

const DesktopLayout = defineAsyncComponent(() => import('@/layout/index.vue'))
const MobileLayout = defineAsyncComponent(() => import('@/layout/MobileLayout.vue'))
const media = window.matchMedia(mobileQuery)
const mobile = ref(media.matches)
const resize = () => { mobile.value = media.matches }
media.addEventListener('change', resize)
onBeforeUnmount(() => media.removeEventListener('change', resize))

const route = useRoute()
const catalog = useCatalog()
const content = useContentStore()
watch(() => [route.name, route.params.id, mobile.value], ([name, id, small]) => {
  if (name && (id || !small)) catalog.load(name)
}, { immediate: true })

watchEffect(() => {
  const file = route.params.id && documentInfo(catalog.data[route.name]?.index.get(route.params.id))
  if (file) content.setContent(file.path, file.enPath, file.type, file.name, file.enName)
  else content.setContent('')
})

const customerInfo = ref(null)
const script = document.createElement('script')
script.src = `${import.meta.env.BASE_URL}Data/Customers.js`
script.onload = () => {
  customerInfo.value = window.Customers?.[0] ?? null
  script.remove()
}
script.onerror = () => script.remove()
document.head.appendChild(script)
</script>

<template>
  <MobileLayout
    v-if="mobile"
    :customer-info="customerInfo"
  />
  <DesktopLayout
    v-else
    class="layout"
    :customer-info="customerInfo"
  />
</template>

<style scoped>
.layout {
  height: 100vh;
  width: 100vw;
}
</style>
