import { shallowReactive, toRaw } from 'vue'
import { buildSections, filterTree } from './fileTree.js'

// Keep UI indexes out of IndexedDB. Dropping a version releases its index too.
const indexes = new WeakMap()
const isDocument = meta => Number(!!(meta?.document && meta.complete))

export function fileIndex(files) {
  const raw = toRaw(files)
  if (!indexes.has(raw)) {
    const stats = shallowReactive({ bytes: 0, count: 0 })
    for (const meta of Object.values(raw)) {
      stats.bytes += meta.size
      stats.count += isDocument(meta)
    }
    indexes.set(raw, { stats, sections: new Map() })
  }
  return indexes.get(raw)
}

export function updateFile(files, url, next) {
  const raw = toRaw(files)
  const old = raw[url]
  files[url] = next
  const index = indexes.get(raw)
  if (!index) return
  const { stats, sections } = index
  stats.bytes += next.size - (old?.size || 0)
  stats.count += isDocument(next) - isDocument(old)
  const delta = Number(!!next.complete) - Number(!!old?.complete)
  if (!delta) return
  // A new completed file changes the shape of the downloaded-only tree.
  // Coalesce those rebuilds, while normal views update their counters immediately.
  for (const section of sections.values()) {
    const folders = section.view.parents.get(url)
    if (section.view.only && section.documents.has(url) && !section.timer) {
      section.timer = setTimeout(() => {
        section.timer = null
        section.status.revision++
      }, 200)
    }
    for (const folder of folders || []) folder.complete += delta
  }
}

function makeView(root, query, only, files, selected) {
  const byPath = new Map()
  const parents = new Map()
  const totals = new Map()
  const metadata = path => files[root.urls.get(path)]
  const [tree] = filterTree([root.node], query, only, metadata)
  function visit(node) {
    if (node.path) return
    const counts = shallowReactive({ complete: node.complete, selected: 0 })
    totals.set(node.id, counts)
    // Each folder's items have already been deduplicated by path.
    for (const { path } of node.items) {
      const url = root.urls.get(path)
      if (!parents.has(url)) parents.set(url, [])
      parents.get(url).push(counts)
      if (!byPath.has(path)) byPath.set(path, [])
      byPath.get(path).push(counts)
      if (selected.has(path)) counts.selected++
    }
    node.children.forEach(visit)
  }
  if (tree) visit(tree)
  return { tree, parents, byPath, totals, query, only }
}

// Catalog rows are replaced as snapshots. A new snapshot invalidates just its own section.
export function indexedSections(version, documentInfo, absolute, query, only, selected) {
  const index = fileIndex(version.files)
  const files = toRaw(version.files)
  const selection = toRaw(selected)
  const result = []
  for (const [name, rows] of Object.entries(version.catalogs)) {
    let section = index.sections.get(name)
    if (section?.rows !== toRaw(rows)) {
      const raw = toRaw(rows)
      const [node] = buildSections({ [name]: raw }, documentInfo)
      const urls = new Map()
      function prepare(item) {
        if (item.path) {
          if (!urls.has(item.path)) urls.set(item.path, absolute(item.path))
          item.url = urls.get(item.path)
        } else item.children.forEach(prepare)
      }
      prepare(node)
      section = { rows: raw, node, urls, documents: new Set(urls.values()), status: shallowReactive({ revision: 0 }) }
      index.sections.set(name, section)
    }
    const revision = only ? section.status.revision : 0
    const view = section.view
    if (!view || view.query !== query || view.only !== only || view.revision !== revision || view.selection !== selection) {
      section.view = makeView(section, query, only, files, selection)
      section.view.revision = revision
      section.view.selection = selection
    }
    if (section.view.tree) result.push(section.view.tree)
  }
  return result
}

export function countsFor(version, node) {
  const section = fileIndex(version.files).sections.get(node.id.split('/')[0])
  return section?.view.totals.get(node.id)
}

export function changeSelection(version, selected, items, checked) {
  const sections = fileIndex(version.files).sections
  for (const item of items) {
    if (selected.has(item.path) === checked) continue
    if (checked) selected.set(item.path, item)
    else selected.delete(item.path)
    for (const section of sections.values()) {
      if (section.view.selection !== toRaw(selected)) continue
      for (const folder of section.view.byPath.get(item.path) || []) folder.selected += checked ? 1 : -1
    }
  }
}
