import { rowsFor } from '@/offline/library.js'
import { documentPath } from '@/offline/template.js'
import { defineStore } from 'pinia'
import { shallowReactive } from 'vue'
import { listToTDesignTree } from '@/util/util.js'

export const sections = {
  AIP: { file: 'AIP', key: 'id' },
  AMDT: { file: 'AMDT', key: 'id' },
  SUPs: { file: 'SUP', key: 'Id' },
  AICs: { file: 'AIC', key: 'Id' },
  NOTAM: { file: 'NOTAM', key: 'SeriesName' },
}

export function documentInfo(row) {
  if (!row) return
  const path = documentPath(row.Document || row.htmlPath || row.pdfPath)
  if (!path) return
  const name = row.SeriesName || row.Serial || row.Subject || row.name_cn || row.name
  return {
    path, name,
    enPath: row.htmlPath && documentPath(row.htmlEnPath) || path,
    enName: row.name || name,
    type: /\.html?(?:[?#]|$)/i.test(path) ? 'html' : 'pdf',
  }
}

export const useCatalog = defineStore('catalog', () => {
  const data = shallowReactive({})
  const status = shallowReactive({})

  let generation = 0
  function reset() {
    generation++
    for (const key of Object.keys(status)) {
      delete data[key]
      delete status[key]
    }
  }

  async function load(name) {
    const section = sections[name]
    if (!section || status[name] === 'loading' || data[name]) return
    status[name] = 'loading'
    const token = generation
    try {
      const rows = await rowsFor(section.file)
      if (token !== generation) return
      const index = new Map(rows.map(row => [String(row[section.key]), row]))
      data[name] = { index, rows: section.key === 'id' ? listToTDesignTree(rows) : rows }
      status[name] = 'ready'
    } catch (error) {
      if (token !== generation) return
      status[name] = 'error'
      console.error(name, error)
    }
  }

  return { data, status, load, reset }
})
