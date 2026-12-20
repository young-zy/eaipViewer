<script setup>
  import { current, readerSource } from '@/offline/library.js'
	import { useContentStore, useLayoutStore, useSettingsStore } from "@/store/index.js";
	import { uiText } from '@/util/uiText.js'
	import { watch, ref, computed, onBeforeUnmount } from 'vue'
	import { enableIframeZoom } from '@/util/iframeZoom.js'

	const props = defineProps({ mobile: Boolean })
	const failed = ref(false)
	const contentStore = useContentStore()

	const layoutStore = useLayoutStore()

	const iframeURL = ref('')

	const iframeDom = ref(null)

	const pdfScrollArea = ref(null)
	const currentScale = ref(1)
	let reader
	watch(() => layoutStore.resizing, resizing => {
		reader?.setResizePaused(resizing)
	}, { flush: 'post' })
	const autoScale = () => reader?.fit()
	const downloadPdf = async () => {
		if (!reader) return
		const originalName = decodeURIComponent(new URL(contentStore.currentFilePath, location.href).pathname.split('/').pop()) || 'document.pdf'
		const fileName = (contentStore.currentFileName || originalName).trim().replace(/[\\/:*?"<>|]/g, '_') || originalName
		const dataVersion = current.value?.DataVersion?.trim().replace(/[\\/:*?"<>|]/g, '_')
		const downloadName = dataVersion ? `${dataVersion}_${fileName}` : fileName
		try {
			const blobUrl = URL.createObjectURL(await reader.download())
			const link = document.createElement('a')
			link.href = blobUrl
			link.download = /\.pdf$/i.test(downloadName) ? downloadName : `${downloadName}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
		} catch (error) {
			console.error(error)
			window.alert(text.value.downloadFailed)
		}
	}
  const pdfSource = ref('')
  const iframeLoading = ref(false)
  const pdfLoading = ref(false)
  const waitingForWorker = ref(false)
  function releasePdf() {
    if (pdfSource.value.startsWith('blob:')) URL.revokeObjectURL(pdfSource.value)
  }
  let sequence = 0
  const load = async () => {
    const token = ++sequence
    const path = contentStore.currentFilePath
    const type = contentStore.currentType
    failed.value = false
    waitingForWorker.value = false
    releasePdf()
    iframeURL.value = pdfSource.value = ''
    pdfLoading.value = !!path && type === 'pdf'
    iframeLoading.value = !!path && type === 'html'
    if (!path) return
    try {
      const source = await readerSource(path, type)
      if (token !== sequence) return
      if (source === null) {
        iframeLoading.value = false
        waitingForWorker.value = true
        if (navigator.serviceWorker.controller) return load()
      } else if (type === 'pdf') {
        pdfSource.value = source instanceof Blob ? URL.createObjectURL(source) : source
      } else iframeURL.value = source
    } catch (e) {
      if (token !== sequence) return
      console.warn(e)
      failed.value = true
      pdfLoading.value = iframeLoading.value = false
    }
  }
  const retryWaitingFile = () => {
    if (waitingForWorker.value && navigator.serviceWorker.controller) load()
  }
  navigator.serviceWorker?.addEventListener('controllerchange', retryWaitingFile)
  onBeforeUnmount(() => {
    sequence++
    navigator.serviceWorker?.removeEventListener('controllerchange', retryWaitingFile)
    releasePdf()
  })
  watch(() => contentStore.currentFilePath, load, { immediate: true })

	watch([pdfScrollArea, pdfSource], async ([container, url], _, onCleanup) => {
		if (!container || !url) return
		const controller = new AbortController()
		const { signal } = controller
		onCleanup(() => {
			controller.abort()
			reader = null
		})
		const onError = error => {
			if (signal.aborted) return
			console.error(error)
			failed.value = true
			pdfLoading.value = false
		}
		try {
			const { openPdf } = await import('@/util/pdfViewer.js')
			if (signal.aborted) return
			reader = openPdf({
				container, url, mobile: props.mobile, signal, onError,
				onScale: scale => { currentScale.value = scale },
				onReady: () => { pdfLoading.value = false },
			})
			reader.setResizePaused(layoutStore.resizing)
		} catch (error) {
			onError(error)
		}
	}, { flush: 'post' })

	const settingsStore = useSettingsStore()
	const text = computed(() => uiText[settingsStore.currentLanguage])

	let disableZoom
	onBeforeUnmount(() => disableZoom?.())
	const prepareIframe = () => {
		disableZoom?.()
		disableZoom = null
		try {
			const doc = iframeDom.value?.contentDocument
			if (!doc?.head) return
			if (props.mobile && !doc.querySelector('meta[name="viewport"]')) {
				const viewport = doc.createElement('meta')
				viewport.name = 'viewport'
				viewport.content = 'width=device-width, initial-scale=1'
				doc.head.appendChild(viewport)
			}
			const style = doc.createElement('style')
			style.textContent = `
				${props.mobile ? "html { overflow: auto; } body { overflow-wrap: anywhere; } img { max-width: 100%; height: auto; }" : ""}
				:root { color-scheme: light; --scrollbar-thumb: #b8c1cc; --scrollbar-track: #f3f5f7; }
				* { scrollbar-width: thin; scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track); }
				*::-webkit-scrollbar { width: 10px; height: 10px; }
				*::-webkit-scrollbar-track { background: var(--scrollbar-track); }
				*::-webkit-scrollbar-thumb { background: var(--scrollbar-thumb); border: 2px solid var(--scrollbar-track); border-radius: 8px; }
				*::-webkit-scrollbar-thumb:hover { background: #929eac; }
				*::-webkit-scrollbar-corner { background: var(--scrollbar-track); }
			`
			doc.getElementById('viewer-scrollbar-style')?.remove()
			style.id = 'viewer-scrollbar-style'
			doc.head.appendChild(style)
			if (props.mobile && doc.body && 'scale' in doc.body.style) {
				style.sheet?.insertRule('html { touch-action: pan-x pan-y; overflow-anchor: none; }')
				style.sheet?.insertRule('body { transform-origin: top left; }')
				disableZoom = enableIframeZoom(doc)
			}
		} catch {
			// Cross-origin iframe documents cannot be styled from the parent page.
		}
	}
	const iframeLoaded = () => {
		prepareIframe()
		iframeLoading.value = false;
	}

	const loading = computed(() => iframeLoading.value || pdfLoading.value)

	let lastZoomTime = 0
	let lastZoomDirection = 0
	let zoomStreak = 0
	const changeScale = (direction) => {
		const now = performance.now()
		zoomStreak = direction === lastZoomDirection && now - lastZoomTime < 450 ? zoomStreak + 1 : 0
		lastZoomTime = now
		lastZoomDirection = direction
		const step = props.mobile ? 10 : [1, 2, 5, 10, 20][Math.min(Math.floor(zoomStreak / 2), 4)]
		displayScale.value = Number(displayScale.value) + direction * step
	}

	const pdfStyle = computed(() => {
		return {
			filter: settingsStore.currentTheme === 'dark' ? 'invert(0.8) hue-rotate(180deg) contrast(1)':'',
		}
	})

	const displayScale = computed({
		get: () => Number((currentScale.value * 100).toFixed(2)),
		set: value => {
			if (Number(value) > 0) reader?.setScale(Number(value) / 100)
		},
	})
</script>

<template>
  <button v-if="waitingForWorker" @click="load">{{ text.waitingForWorker }} · {{ text.retry }}</button>
  <button v-else-if="failed" @click="load">{{ text.failed }} · {{ text.retry }}</button>
  <slot v-else-if="loading" name="loading">
    <t-loading class="loading" :text="text.loading" size="medium" />
  </slot>
  <div
    v-show="!loading && !failed && !waitingForWorker"
    class="main-frame"
    :class="{
      'mobile-frame': mobile,
      'main-frame--pdf': contentStore.currentType === 'pdf',
      'main-frame--html': contentStore.currentType === 'html',
    }"
  >
    <div
      v-if="contentStore.currentType === 'pdf' && !failed"
      class="pdf-container"
    >
      <slot v-if="mobile" name="toolbar" :scale="displayScale" :zoom="changeScale" :fit="autoScale" :download="downloadPdf" />
      <div v-else
        class="pdf-tool-bar"
      >
        <div class="pdf-zoom-left">
          <t-button variant="outline" @click="autoScale">{{ text.autoScale }}</t-button>
          <t-button variant="outline" @click="changeScale(-1)">−</t-button>
        </div>
        <t-input-number
          v-model="displayScale"
          theme="normal"
          :decimal-places="2"
          :auto-width="true"
          align="right"
          suffix="%"
        />
        <t-button class="pdf-zoom-in" variant="outline" @click="changeScale(1)">+</t-button>
        <t-button class="pdf-download" variant="outline" @click="downloadPdf">{{ text.downloadPdf }}</t-button>
      </div>
      <div class="pdf-viewport">
        <div :key="pdfSource" ref="pdfScrollArea" class="pdf-scroll-area">
          <div class="pdfViewer" :style="pdfStyle" />
        </div>
      </div>
    </div>
    <div v-if="contentStore.currentType === 'html'" class="html-container">
      <iframe
        v-if="iframeURL"
        :key="iframeURL"
        ref="iframeDom"
        class="iframe"
        :src="iframeURL"
        :title="contentStore.currentFileName"
        :style="{
          filter: settingsStore.currentTheme === 'dark' ? 'invert(0.8) contrast(0.8)':'',
          pointerEvents: layoutStore.resizing ? 'none': 'auto', // prevent iframe event on resizing
        }"
        @load="iframeLoaded"
      />
    </div>
    <div
      v-show="contentStore.currentType !== 'pdf' && contentStore.currentType !== 'html'"
      class="empty"
    >
      <span>
        {{ text.selectFile }}
      </span>
    </div>
  </div>
</template>

<style scoped>
	.loading {
		height: calc(100vh - 132px);
		width: 100%;
	}
	.main-frame {
		box-sizing: border-box;
		width: 100%;
		min-width: 0;
		height: calc(100vh - 132px);
		max-height: calc(100vh - 132px);
		overflow: auto;
		&.main-frame--pdf {
			overflow: hidden;
			padding-left: 0;
			padding-right: 0;
		}
		&.main-frame--html {
			overflow: hidden;
		}
		padding-left: 32px;
		padding-right: 32px;
		.html-container {
			height: 100%;
		}
		.iframe {
			display: block;
			height: 100%;
			width: 100%;
			border: 0;
		}
		.empty {
			height: 100%;
			width: 100%;
			display: flex;
			justify-content: center;
			align-items: center;
			align-content: center;
		}
		.pdf-container {
			height: 100%;
			width: 100%;
			display: flex;
			flex-direction: column;
			min-width: 0;
		}
		.pdf-viewport {
			flex: 1;
			position: relative;
			min-height: 0;
		}
		.pdf-scroll-area {
			position: absolute;
			inset: 0;
			overflow: auto;
			overflow-anchor: none;
		}
		.pdf-tool-bar {
			flex: 0 0 48px;
			position: relative;
			display: grid;
			grid-template-columns: 1fr auto 1fr;
			align-items: center;
			.pdf-zoom-left {
				justify-self: end;
				display: flex;
				align-items: center;
			}
			.pdf-zoom-in {
				justify-self: start;
			}
			.pdf-download {
				position: absolute;
				right: 0;
			}
		}
		.t-button {
			margin-left: 4px;
			margin-right: 4px;
		}
	}
	.main-frame.mobile-frame {
		.pdf-scroll-area {
			touch-action: pan-x pan-y;
		}
		height: 100%;
		max-height: 100%;
		padding: 0;
	}
</style>
