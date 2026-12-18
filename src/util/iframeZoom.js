// Keep the HTML document's layout width stable while zooming its contents.
export function enableIframeZoom(doc) {
  const win = doc.defaultView
  const body = doc.body
  const controller = new AbortController()
  const options = { passive: false, capture: true, signal: controller.signal }
  let scale = 1
  let anchor

  function measure([a, b]) {
    return {
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    }
  }

  function stop() {
    anchor = null
  }

  doc.addEventListener('touchstart', event => {
    stop()
    if (event.touches.length !== 2) return
    const point = measure(event.touches)
    if (!point.distance) return
    event.preventDefault()
    const rect = body.getBoundingClientRect()
    anchor = {
      x: (point.x - rect.left) / scale,
      y: (point.y - rect.top) / scale,
      ratio: scale / point.distance,
    }
  }, options)

  doc.addEventListener('touchmove', event => {
    if (!anchor || event.touches.length !== 2) return
    event.preventDefault()
    const point = measure(event.touches)
    scale = Math.max(1, Math.min(5, point.distance * anchor.ratio))
    body.style.scale = scale === 1 ? '' : String(scale)
    const rect = body.getBoundingClientRect()
    win.scrollBy({
      left: rect.left + anchor.x * scale - point.x,
      top: rect.top + anchor.y * scale - point.y,
      behavior: 'instant',
    })
  }, options)

  doc.addEventListener('touchend', stop, options)
  doc.addEventListener('touchcancel', stop, options)
  // Safari also dispatches gesture events for a two-finger pinch.
  for (const type of ['gesturestart', 'gesturechange']) {
    doc.addEventListener(type, event => event.preventDefault(), options)
  }
  return () => controller.abort()
}
