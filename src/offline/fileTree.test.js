import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSections, filterTree, selectItems, selectionState } from './fileTree.js'

const sections = buildSections({
  AIP: [
    { id: 1, name_cn: '首都机场', name: 'ZBAA' },
    { id: 2, pId: '1', name_cn: '机场图' },
    { id: 3, pId: 2, file: { name: '停机位', enName: 'Parking', path: '/cn', enPath: '/en' } },
    { id: 4, pId: 1, file: { name: '共享资料', path: '/cn', enPath: '/cn' } },
    { id: 5, pId: 99, file: { name: '独立文件', path: '/other', enPath: '/other' } },
  ],
}, row => row.file)
const metadata = path => path === '/cn' ? { complete: true } : undefined

test('多选合并重复文件，取消子目录后父级显示半选', () => {
  const [root] = filterTree(sections, '', false, metadata)
  const [airport, other] = root.children
  const selected = new Map()
  selectItems(selected, airport.items, true)
  selectItems(selected, airport.children[0].items, true)
  assert.equal(selected.size, 2)
  assert.equal(selectionState(selected, root.items).indeterminate, true)
  selectItems(selected, other.items, true)
  assert.equal(selectionState(selected, root.items).checked, true)
  selectItems(selected, airport.items, false)
  assert.deepEqual([...selected.keys()], ['/other'])
})

test('仅展示已下载时排除部分缓存及空目录', () => {
  assert.deepEqual(filterTree(sections, '', true, () => ({ complete: false })), [])
})

test('保留目录和中英文文件，缺失父节点时文件仍可访问', () => {
  const [root] = filterTree(sections, '', false, metadata)
  const [airport, other] = root.children
  assert.equal(other.path, '/other')
  assert.deepEqual(airport.children[0].children.map(n => n.language), ['中文', 'EN'])
  assert.equal(airport.children[1].path, '/cn')
  assert.equal(root.complete, 1)
  assert.equal(root.items.length, 3)
})

test('机场匹配包含子树，文件匹配仅下载结果，保留上级目录', () => {
  const [airport] = filterTree(sections, 'zbaa', false, metadata)
  assert.equal(airport.items.length, 2)
  const [result] = filterTree(sections, '/en', false, metadata)
  assert.equal(result.children[0].children[0].title, '机场图')
  assert.deepEqual(result.items.map(n => n.path), ['/en'])
  assert.deepEqual(filterTree(sections, '/en', true, metadata), [])
  assert.equal(filterTree(sections, '', true, metadata)[0].items.length, 1)
})
