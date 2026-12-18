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
  const path = row.Document || row.htmlPath || row.pdfPath
  if (!path) return
  const name = row.SeriesName || row.Serial || row.Subject || row.name_cn || row.name
  return {
    path, name,
    enPath: row.htmlPath && row.htmlEnPath || path,
    enName: row.name || name,
    type: row.htmlPath ? 'html' : 'pdf',
  }
}

export const useCatalog = defineStore('catalog', () => {
  const data = shallowReactive({})
  const status = shallowReactive({})

  async function load(name) {
    const section = sections[name]
    if (!section || status[name] === 'loading' || data[name]) return
    status[name] = 'loading'
    try {
      const response = await fetch(`${import.meta.env.VITE_DATA_BASE_URL}/Data/JsonPath/${section.file}.JSON`)
      if (!response.ok) throw new Error(response.statusText)
      const rows = await response.json()
      const index = new Map(rows.map(row => [String(row[section.key]), row]))
      data[name] = { index, rows: section.key === 'id' ? listToTDesignTree(rows) : rows }
      status[name] = 'ready'
    } catch (error) {
      status[name] = 'error'
      console.error(name, error)
    }
  }

  return { data, status, load }
})
