<script setup>
import { computed, ref, watch } from 'vue'
import { Dialog, Button } from 'tdesign-vue-next'
import { Popup, Button as MobileButton } from 'tdesign-mobile-vue'
import { check, library as s } from '@/offline/library.js'
import { challengeUrl } from '@/offline/storage.js'
import TurnstileCheck from './TurnstileCheck.vue'

const props = defineProps({ mobile: Boolean, paused: Boolean })
const emit = defineEmits(['defer'])
const UiButton = computed(() => props.mobile ? MobileButton : Button)
const buttonSize = computed(() => props.mobile ? 'small' : 'medium')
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
})

async function resume() {
  if (locked.value) return
  await check(true)
  if (challengeUrl.value) stillBlocked.value = true
}
</script>

<template>
  <component :is="mobile ? Popup : Dialog" :visible="true" :z-index="5000"
             v-bind="mobile ? { placement: 'center', closeOnOverlayClick: false } : {
               width: 'min(440px, 94vw)', header: false, footer: false, closeBtn: false,
               placement: 'center', closeOnOverlayClick: false,
             }"
             aria-label="安全验证" @close="emit('defer')">
    <div class="verification" role="alert">
      <b>Cloudflare 安全验证</b>
      <div v-if="paused">下载已暂停，验证后将核对版本并继续下载。</div>
      <div v-if="stillBlocked">验证后仍无法获取资料，请尝试新窗口验证。</div>
      <TurnstileCheck v-else-if="sitekey" :sitekey="sitekey" @verified="verified = true">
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
        <UiButton :size="buttonSize" theme="default" @click="emit('defer')">稍后验证</UiButton>
      </div>
    </div>
  </component>
</template>

<style scoped>
.verification {
  box-sizing: border-box;
  width: min(360px, 88vw);
  max-width: 100%;
  max-height: 80dvh;
  overflow: auto;
  margin: auto;
  font: 14px/1.6 system-ui;
  color: var(--td-text-color-primary);
}
.verification b { display: block; font-size: 18px; margin-bottom: 8px; }
.actions { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
.actions a { margin-right: auto; color: var(--td-brand-color); }
@media (width < 768px), (pointer: coarse) {
  .verification { padding: 20px; }
}
</style>
