// Resolve the templates' dynamic script without executing downloaded code.
const general = new Set([
  'THREEFREETEXT', 'GENSUPAICRECORD', 'GENABBR', 'GENLOCATIONINDICATORS',
  'GENRADIONAVIGATIONAID', 'GENSUNRISESUNSET', 'FLIGHTAREA', 'CTAAREA', 'APPAREA',
  'ROUTE', 'RADIONAVAID', 'DESIGNATEDPOINT', 'WARNING', 'ADINDEX', 'ADCERTIFICATION',
])
export function templateScript(url) {
  if (!/_AIP\.html/i.test(url)) return null
  const page = new URL(url)
  const name = page.pathname.match(/\/HtmlTemplate\/Html\/([A-Z]+)_AIP\.html$/i)?.[1].toUpperCase()
  if (!general.has(name) && name !== 'AOI') return null
  const folder = page.searchParams.get('fileName')
  const id = page.searchParams.get('jsId')
  const type = page.searchParams.get('type')
  const segments = folder ? folder.split('/') : []
  if (name === 'AOI') {
    segments.push('Terminal', page.searchParams.get('locationIndicatorIcao'), (id || 'AOI_AIP') + '.js')
  } else {
    const typed = ['THREEFREETEXT', 'ROUTE', 'WARNING'].includes(name)
    if (!id && typed && !type) return null
    segments.push('GeneralDoc', id ? id + '.js' : name + (typed ? '_' + type : '') + '_AIP.js')
  }
  if (segments.some(part => !part || part === '.' || part === '..' || /[\\/]/.test(part))) return null
  return new URL('../../' + segments.map(encodeURIComponent).join('/'), page).href
}

// Images are relative to the HTML document, not to GeneralDoc or Terminal.
export function templateImages(text, page) {
  const images = new Set()
  for (const match of text.matchAll(/\bImages[\\/]+([^"'<>\\/\r\n]+?\.(?:png|jpe?g|gif|webp|svg))\b/gi)) {
    images.add(new URL('Images/' + match[1], page).href)
  }
  return [...images]
}

export function alternateTemplateUrl(url) {
  const target = new URL(url)
  target.pathname = target.pathname.replace(/\/HtmlTemplate\/Html\//i, part =>
    part === '/HtmlTemplate/HTML/' ? '/HtmlTemplate/Html/' : '/HtmlTemplate/HTML/')
  return target.href === url ? null : target.href
}

// Missing hover icons in airport.css do not affect the document itself.
export function decorative(url) {
  return /\/HtmlTemplate\/Style\/css\/Image\/down(?:_hover)?\.png$/i.test(new URL(url).pathname)
}

export function documentPath(value) {
  if (!value) return null
  const path = value.replaceAll('\\', '/')
  return /\.(?:html?|pdf)$/i.test(path.split(/[?#]/, 1)[0]) ? path : null
}
