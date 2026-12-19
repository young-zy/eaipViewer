<script>
let loading
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (!loading) loading = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      clearTimeout(timer)
      script.remove()
      loading = null
      reject(new Error('验证组件加载失败'))
    }
    const timer = setTimeout(fail, 15000)
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.onerror = fail
    script.onload = () => {
      clearTimeout(timer)
      if (window.turnstile) resolve(window.turnstile)
      else fail()
    }
    document.head.append(script)
  })
  return loading
}
</script>

<script setup>
import { ref, watch } from 'vue'

const props = defineProps({ sitekey: String })
const emit = defineEmits(['verified'])
const container = ref(null)
const message = ref('正在加载安全验证…')
const failed = ref(false)
const attempt = ref(0)

watch([container, attempt], async ([element], _, onCleanup) => {
  if (!element) return
  const controller = new AbortController()
  let widget, submitting = false
  onCleanup(() => {
    controller.abort()
    if (widget != null) window.turnstile.remove(widget)
  })
  failed.value = false
  message.value = '正在加载安全验证…'
  function fail(text) {
    if (controller.signal.aborted) return
    failed.value = true
    message.value = text
  }
  async function verify(token) {
    if (submitting || controller.signal.aborted || failed.value) return
    submitting = true
    message.value = '正在核验…'
    const timer = setTimeout(() => {
      fail('验证超时，请重试。')
      controller.abort()
    }, 12000)
    try {
      const response = await fetch('/api/turnstile/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
        signal: controller.signal,
        cache: 'no-store',
        redirect: 'error',
      })
      if (!response.ok || (await response.json())?.success !== true) {
        fail('验证未通过，请重新验证或在新窗口完成验证。')
        return
      }
      if (controller.signal.aborted) return
      message.value = '验证已通过，正在恢复请求…'
      emit('verified')
    } catch {
      fail('验证服务暂时不可用，请在新窗口完成验证。')
    } finally {
      clearTimeout(timer)
    }
  }
  try {
    const api = await loadTurnstile()
    if (controller.signal.aborted) return
    message.value = ''
    widget = api.render(element, {
      sitekey: props.sitekey,
      size: element.clientWidth && element.clientWidth < 300 ? 'compact' : 'flexible',
      retry: 'never',
      callback: verify,
      'error-callback': () => { fail('验证组件不可用，请重试。'); return true },
      'expired-callback': () => fail('验证已过期，请重试。'),
      'timeout-callback': () => fail('验证超时，请重试。'),
    })
  } catch {
    fail('无法加载验证组件，请重试或在新窗口完成验证。')
  }
}, { flush: 'post' })
</script>

<template>
  <div ref="container" class="turnstile-widget" />
  <div aria-live="polite">{{ message }}</div>
  <slot v-if="failed" name="retry" :retry="() => attempt++" />
</template>

<style scoped>
.turnstile-widget { margin-top: 8px; max-width: 400px; }
</style>
