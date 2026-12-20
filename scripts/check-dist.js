import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const page = readFileSync('dist/index.html', 'utf8')
const worker = readFileSync('dist/offline-worker.js', 'utf8')
const build = page.match(/<html\b[^>]*\bdata-build="(\d+)"/)?.[1]
const manifest = worker.match(/^const BUILD_ID=(\d+), ASSETS=(\[.*\])$/m)
assert.ok(build && manifest, 'Missing website build ID or Service Worker manifest')
assert.equal(manifest[1], build, 'Service Worker and index.html builds differ')

const assets = new Set(JSON.parse(manifest[2]))
function checkFile(path) {
  const file = statSync(join('dist', path))
  assert.ok(file.isFile() && file.size, 'Missing or empty file: ' + path)
}
for (const path of assets) checkFile(path)
for (const path of ['index.html', ...readdirSync('dist/assets').map(name => 'assets/' + name)]) {
  assert.ok(assets.has(path), 'Not precached: ' + path)
}
for (const [, path] of page.matchAll(/(?:src|href)="(?:\.\/|\/)?(assets\/[^"]+)"/g)) {
  assert.ok(assets.has(path), 'Unknown entry asset: ' + path)
}
for (const pattern of [/\/pdfViewer-.*\.css$/, /\/pdfViewer-.*\.js$/, /\/pdf\.worker.*\.mjs$/]) {
  assert.ok([...assets].some(path => pattern.test(path)), 'Missing PDF.js asset: ' + pattern)
}
for (const [folder, pattern] of Object.entries({
  cmaps: /\.bcmap$/, standard_fonts: /\.(ttf|pfb)$/, wasm: /\.wasm$/, iccs: /\.icc$/, images: /\.svg$/,
})) {
  const dir = 'pdfjs/' + folder
  const files = readdirSync(join('dist', dir)).filter(name => pattern.test(name))
  assert.ok(files.length, 'Missing PDF.js resources in ' + dir)
  for (const name of files) checkFile(join(dir, name))
}
console.log('Verified build', build, 'with', assets.size, 'precached files')
