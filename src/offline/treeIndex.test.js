import test from 'node:test'
import assert from 'node:assert/strict'
import { computed, reactive, shallowReactive } from 'vue'
import { changeSelection, countsFor, fileIndex, indexedSections, updateFile } from './treeIndex.js'

const doc = row => row.path && { path: row.path, enPath: row.path, name: row.path }
function fixture() {
  const v = reactive({ files: {}, catalogs: {
    AIP: [{ id: '1', name: 'airport' }, { pId: '1', path: 'a' }, { path: 'a' }, { path: 'b' }],
    AMDT: [{ path: 'a' }],
  } })
  const selected = shallowReactive(new Map())
  const list = (query = '', only = false) => indexedSections(v, doc, path => '/' + path, query, only, selected)
  return { v, selected, list }
}
const complete = { document: true, complete: true, size: 10 }

test('文件状态只更新关联目录，同路径跨栏目共享，目录快照按栏目复用', () => {
  const { v, list } = fixture()
  const view = computed(() => list())
  const initial = view.value
  const [aip, amdt] = initial
  updateFile(v.files, '/a', complete)
  assert.equal(view.value, initial)
  assert.equal(list()[0], aip)
  for (const node of [aip, aip.children[0], amdt]) assert.equal(countsFor(v, node).complete, 1)
  updateFile(v.files, '/a', { ...complete, size: 12 })
  updateFile(v.files, '/image', { size: 5 })
  assert.equal(fileIndex(v.files).stats.bytes, 17)
  assert.equal(fileIndex(v.files).stats.count, 1)
  assert.equal(countsFor(v, aip).complete, 1)
  updateFile(v.files, '/a', { ...complete, complete: false })
  assert.equal(countsFor(v, aip).complete, 0)
  v.catalogs.AMDT = [{ path: 'b' }]
  assert.equal(view.value[0], aip)
  assert.notEqual(view.value[1], amdt)
})

test('跨栏目勾选及搜索切换后，选中计数与去重后的文件一致', () => {
  const { v, selected, list } = fixture()
  const [aip, amdt] = list()
  changeSelection(v, selected, aip.items, true)
  changeSelection(v, selected, amdt.items, true)
  assert.equal(countsFor(v, aip).selected, 2)
  assert.equal(countsFor(v, amdt).selected, 1)
  const [result] = list('airport')
  assert.equal(countsFor(v, result).selected, 1)
  changeSelection(v, selected, result.items, false)
  assert.equal(countsFor(v, list()[0]).selected, 1)
  changeSelection(v, selected, selected.values(), false)
  assert.equal(countsFor(v, list()[0]).selected, 0)
})

test('仅已下载模式合并刷新，普通模式不重建目录', async () => {
  const { v, list } = fixture()
  const view = computed(() => list('', true))
  assert.deepEqual(view.value, [])
  updateFile(v.files, '/a', complete)
  updateFile(v.files, '/b', complete)
  assert.deepEqual(view.value, [])
  await new Promise(resolve => setTimeout(resolve, 240))
  assert.deepEqual(view.value.map(node => node.items.length), [2, 1])
})
