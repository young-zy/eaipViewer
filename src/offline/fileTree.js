// A document may appear under multiple folders. Keep every location but download each URL once.
export function uniqueFiles(items) {
  return [...new Map(items.map(item => [item.path, item])).values()]
}

export function selectionState(selected, items) {
  const count = items.reduce((n, item) => n + Number(selected.has(item.path)), 0)
  return { checked: count > 0 && count === items.length, indeterminate: count > 0 && count < items.length }
}

export function selectItems(selected, items, checked) {
  for (const item of items) {
    if (checked) selected.set(item.path, item)
    else selected.delete(item.path)
  }
}

export function buildSections(catalogs, documentInfo) {
  return Object.entries(catalogs).map(([name, rows]) => {
    const root = { id: name, title: name, children: [] }
    const parents = new Map(rows.filter(row => row.id != null && row.id !== '')
      .map(row => [String(row.id), row]))
    const folders = new Map()
    for (const [index, row] of rows.entries()) {
      const file = documentInfo(row)
      if (!file) continue
      const chain = []
      const seen = new Set([row])
      let parent = parents.get(String(row.pId))
      while (parent && !seen.has(parent)) {
        seen.add(parent)
        chain.push(parent)
        parent = parents.get(String(parent.pId))
      }
      let branch = root
      for (const folder of chain.reverse()) {
        const id = name + '/folder/' + folder.id
        if (!folders.has(id)) {
          const node = { id, title: folder.name_cn || folder.name || String(folder.id),
            alias: folder.name, children: [] }
          branch.children.push(node)
          folders.set(id, node)
        }
        branch = folders.get(id)
      }
      const bilingual = file.path !== file.enPath
      for (const path of new Set([file.path, file.enPath])) {
        const english = path !== file.path
        branch.children.push({
          id: name + '/file/' + index + '/' + Number(english),
          title: (english && file.enName) || file.name || path.split('/').pop(),
          alias: [row.name, row.Subject, row.Serial, row.name_cn].join(' '),
          language: bilingual ? (english ? 'EN' : '中文') : '',
          path, type: file.type,
        })
      }
    }
    return root
  })
}

export function filterTree(nodes, query, cachedOnly, metadata) {
  function visit(node, matched) {
    const hit = matched || !query ||
      [node.title, node.alias, node.path].some(text => String(text ?? '').toLowerCase().includes(query))
    if (node.path) {
      const meta = metadata(node.path)
      if (!hit || (cachedOnly && !meta?.complete)) return null
      return { ...node, meta, items: [node] }
    }
    const children = node.children.map(child => visit(child, hit)).filter(Boolean)
    if (!children.length && (query || cachedOnly)) return null
    const items = uniqueFiles(children.flatMap(child => child.items))
    const complete = items.filter(item => metadata(item.path)?.complete).length
    return { ...node, children, items, complete }
  }
  return nodes.map(node => visit(node, false)).filter(Boolean)
}
