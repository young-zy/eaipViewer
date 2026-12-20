import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { EventBus, PDFLinkService, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs'
import 'pdfjs-dist/web/pdf_viewer.css'
import { enablePdfPinch } from './usePdfPinch.js'

GlobalWorkerOptions.workerSrc = workerUrl
const assets = new URL(import.meta.env.BASE_URL + 'pdfjs/', document.baseURI).href

export function openPdf({ container, url, mobile, signal, onScale, onReady, onError }) {
  const eventBus = new EventBus()
  const linkService = new PDFLinkService({ eventBus })
  const viewer = new PDFViewer({
    container, eventBus, linkService, abortSignal: signal,
    removePageBorders: true,
    imageResourcesPath: assets + 'images/',
  })
  linkService.setViewer(viewer)
  if (mobile) enablePdfPinch(viewer, signal)

  const fit = () => { viewer.currentScaleValue = 'page-width' }
  let lastWidth = 0
  const resize = new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width
    if (!width || width === lastWidth || !viewer.pagesCount) return
    if (!lastWidth || mobile || viewer.currentScaleValue === 'page-width') fit()
    lastWidth = width
  })
  eventBus.on('scalechanging', ({ scale }) => onScale(scale))
  let ready = false
  let paused = false
  const setResizePaused = value => {
    paused = !mobile && value
    if (!ready || signal.aborted) return
    // Observing again delivers the current size, including changes during the drag.
    if (paused) resize.disconnect()
    else resize.observe(container)
  }
  eventBus.on('pagesinit', () => {
    ready = true
    onReady()
    setResizePaused(paused)
  })
  eventBus.on('pagerendered', ({ error }) => {
    if (error) onError(error)
  })

  const task = getDocument({
    url,
    cMapUrl: assets + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: assets + 'standard_fonts/',
    wasmUrl: assets + 'wasm/',
    iccUrl: assets + 'iccs/',
  })
  signal.addEventListener('abort', () => {
    resize.disconnect()
    viewer.setDocument(null)
    linkService.setDocument(null)
    task.destroy()
  }, { once: true })

  task.promise.then(doc => {
    if (signal.aborted) return
    linkService.setDocument(doc)
    viewer.setDocument(doc)
    return viewer.pagesPromise
  }).catch(onError)

  return {
    fit,
    setResizePaused,
    setScale(scale) { viewer.currentScale = Math.max(0.1, Math.min(25, scale)) },
    async download() { return new Blob([await viewer.pdfDocument.getData()], { type: 'application/pdf' }) },
  }
}
