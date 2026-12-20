<script setup>
import { library, status as versionStatus, dueWithoutUpdate } from '@/offline/library.js'
import { computed, ref, defineAsyncComponent } from 'vue'
import { useRoute } from 'vue-router'
import {
  Navbar as MobileNavbar, Button as MobileButton, ConfigProvider as MobileConfig,
  Empty as MobileEmpty, Popup as MobilePopup, Loading as MobileLoading,
} from 'tdesign-mobile-vue'
import 'tdesign-mobile-vue/es/style/index.css'
import en from 'tdesign-mobile-vue/es/locale/en_US.mjs'
import cn from 'tdesign-mobile-vue/es/locale/zh_CN.mjs'
import { CloudDownloadIcon, DownloadIcon, EllipsisIcon, FileIcon, FolderOpenIcon, MoonIcon, SunnyIcon } from 'tdesign-icons-vue-next'

import FileCascader from '@/components/FileCascader.vue'
import { useContentStore, useSettingsStore } from '@/store/index.js'
import { useCatalog } from '@/store/catalog.js'
import { uiText } from '@/util/uiText.js'

const MainFrame = defineAsyncComponent(() => import('@/components/MainFrame.vue'))
defineProps({ customerInfo: { type: Object, default: null } })
const settings = useSettingsStore()
const content = useContentStore()
const route = useRoute()
const catalog = useCatalog()
const status = computed(() => route.params.id && catalog.status[route.name])
const chinese = computed(() => settings.currentLanguage === 'cn')
const dark = computed(() => settings.currentTheme === 'dark')
const text = computed(() => uiText[settings.currentLanguage])
const showFiles = ref(false)
const showMore = ref(false)

// A pinch starting on the navbar must not zoom the host page or activate a button.
let pinchingHeader = false
function handleHeaderTouch(event) {
  if (event.type === 'touchstart' && event.touches.length === 1) pinchingHeader = false
  if (event.type.startsWith('gesture') || event.touches.length > 1) pinchingHeader = true
  if (pinchingHeader && event.cancelable) event.preventDefault()
}

// During momentum scrolling the browser can deliver touchend without a click.
function openCatalogOnTap(event) {
  if (pinchingHeader || event.touches.length || event.changedTouches.length !== 1) return
  const { clientX, clientY } = event.changedTouches[0]
  const bounds = event.currentTarget.getBoundingClientRect()
  if (clientX < bounds.left || clientX > bounds.right || clientY < bounds.top || clientY > bounds.bottom) return
  if (event.cancelable) event.preventDefault()
  showFiles.value = true
}
</script>

<template>
  <MobileConfig :global-config="chinese ? cn : en">
    <div class="mobile">
      <header
        @touchstart.capture="handleHeaderTouch"
        @touchmove.capture="handleHeaderTouch"
        @gesturestart.capture="handleHeaderTouch"
        @gesturechange.capture="handleHeaderTouch"
      >
        <MobileNavbar
          :fixed="false"
          :title="content.currentFileName || 'eAIP'"
        >
          <template #left>
            <button
              :aria-label="text.catalog"
              @touchend="openCatalogOnTap"
              @click="showFiles = true"
            >
              <FolderOpenIcon />
            </button>
          </template>
          <template #right>
            <button
              :aria-label="text.theme"
              @click="settings.setTheme(dark ? 'light' : 'dark')"
            >
              <SunnyIcon v-if="dark" />
              <MoonIcon v-else />
            </button>
            <button
              :aria-label="text.more"
              @click="showMore = true"
            >
              <EllipsisIcon />
            </button>
          </template>
        </MobileNavbar>
        <div v-if="library.selected" class="version-info" role="status">
          {{ library.selected }} · <span :class="{ 'version-due': dueWithoutUpdate() }">{{ versionStatus }}</span>
        </div>
      </header>
      <main>
        <MobileLoading
          v-if="status === 'loading'"
          :text="text.loading"
        />
        <MobileEmpty
          v-else-if="content.isEmpty"
          :description="status === 'error' ? text.failed : status ? text.missing : text.choose"
        >
          <template #icon>
            <FileIcon size="60px" />
          </template>
          <template #action>
            <MobileButton
              v-if="status === 'error'"
              variant="text"
              @click="catalog.load(route.name)"
            >
              {{ text.retry }}
            </MobileButton>
            <MobileButton
              theme="primary"
              @click="showFiles = true"
            >
              {{ text.catalog }}
            </MobileButton>
          </template>
        </MobileEmpty>
        <MainFrame
          v-else
          mobile
        >
          <template #loading>
            <MobileLoading :text="text.loading" />
          </template>
          <template #toolbar="{ scale, zoom, fit, download }">
            <div class="tools">
              <button
                aria-label="−"
                @click="zoom(-1)"
              >
                −
              </button>
              <output>{{ Math.round(scale) }}%</output>
              <button
                aria-label="+"
                @click="zoom(1)"
              >
                +
              </button>
              <MobileButton
                size="small"
                variant="text"
                theme="primary"
                @click="fit"
              >
                {{ text.fit }}
              </MobileButton>
              <button
                :aria-label="text.downloadPdf"
                @click="download"
              >
                <DownloadIcon />
              </button>
            </div>
          </template>
        </MainFrame>
      </main>
      <FileCascader v-model="showFiles" />
      <MobilePopup
        v-model="showMore"
        placement="bottom"
        rounded
      >
        <section class="info">
          <MobileButton
            block
            variant="outline"
            @click="showMore = false; library.open = true"
          >
            <template #icon><CloudDownloadIcon /></template>
            {{ chinese ? '离线管理' : 'Offline management' }}
          </MobileButton>
          <MobileButton
            block
            variant="outline"
            @click="settings.setLanguage(chinese ? 'en' : 'cn')"
          >
            {{ chinese ? 'English' : '中文' }}
          </MobileButton>
          <template v-if="customerInfo">
            <strong>{{ customerInfo.DataName }} · {{ customerInfo.DataVersion }}</strong>
            <span>{{ text.published }} · {{ customerInfo.PublishDate }}</span>
            <span>截止日期 · {{ customerInfo.Deadline }}</span>
          </template>
          <a
            href="https://github.com/young-zy/eaipViewer"
            target="_blank"
            rel="noopener"
          >{{ text.source }} GitHub ↗</a>
        </section>
      </MobilePopup>
    </div>
  </MobileConfig>
</template>

<style scoped>
.version-info {
  padding: 5px 12px;
  font-size: 12px;
  text-align: center;
  color: var(--td-text-color-secondary);
}
.mobile {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  height: 100vh;
  height: 100dvh;
  padding-inline: env(safe-area-inset-left) env(safe-area-inset-right);
  background: var(--td-bg-color-container);
  color: var(--td-text-color-primary);
  font: 14px system-ui, "Microsoft YaHei", sans-serif;
}
header {
  flex: none;
  touch-action: pan-x pan-y;
}
main {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template: 100% / 100%;
  place-items: center;
  background: var(--td-bg-color-page);
}
.mobile :deep(.t-empty__description) { color: var(--td-text-color-secondary); }
.mobile :deep(.t-navbar__center-title) { max-width: calc(100vw - 204px); }
button:not(.t-button) {
  display: inline-grid;
  place-items: center;
  background: none;
  border: 0;
  color: inherit;
  font-size: 22px;
  width: 42px;
  height: 44px;
  padding: 0;
  vertical-align: middle;
}
.tools {
  order: 1;
  display: flex;
  align-items: center;
  justify-content: space-evenly;
  padding: 4px 0 calc(4px + env(safe-area-inset-bottom));
  background: var(--td-bg-color-container);
  border-top: 1px solid var(--td-component-stroke);
}
.info {
  display: grid;
  gap: 16px;
  padding: 24px 24px calc(24px + env(safe-area-inset-bottom));
  color: var(--td-text-color-primary);
  font: 14px system-ui, sans-serif;
}
.info a { color: var(--td-brand-color); }
</style>
