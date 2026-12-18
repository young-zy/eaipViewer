function measure([a, b]) {
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
    distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
  }
}

export function enablePdfPinch(viewer, signal) {
  let anchor
  let initialScale
  const options = { passive: false, signal }
  viewer.container.addEventListener('touchstart', event => {
    anchor = null
    if (event.touches.length !== 2 || !viewer.pagesCount) return
    const center = measure(event.touches)
    if (!center.distance) return
    event.preventDefault()
    const page = document.elementFromPoint(center.x, center.y)?.closest('.page')
      ?? viewer.getPageView(viewer.currentPageNumber - 1).div
    const bounds = page.getBoundingClientRect()
    anchor = {
      page,
      x: (center.x - bounds.left) / bounds.width,
      y: (center.y - bounds.top) / bounds.height,
    }
    initialScale = viewer.currentScale / center.distance
  }, options)

  viewer.container.addEventListener('touchmove', event => {
    if (!anchor || event.touches.length !== 2) return
    event.preventDefault()
    const point = measure(event.touches)
    viewer.updateScale({
      scaleFactor: initialScale * point.distance / viewer.currentScale,
      drawingDelay: 180,
    })
    // Anchor to the actual page, including its margins and the mobile toolbar offset.
    const bounds = anchor.page.getBoundingClientRect()
    viewer.container.scrollBy(
      bounds.left + bounds.width * anchor.x - point.x,
      bounds.top + bounds.height * anchor.y - point.y,
    )
  }, options)

  const stop = () => { anchor = null }
  viewer.container.addEventListener('touchend', stop, { signal })
  viewer.container.addEventListener('touchcancel', stop, { signal })
}
