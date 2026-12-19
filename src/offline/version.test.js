import test from 'node:test'
import assert from 'node:assert/strict'
import { beijing, compareVersions, notice, parseCustomer, validity } from './version.js'

const sample = parseCustomer(`var Customers = [{
  IataCode: "", DataName: "2026-09", DataVersion: "2026-09.V1",
  EffectiveDate: "2609021600", Deadline: "2026-10-01 00:00:00",
  EffectiveShow: "2026-10-01 00:00:00", PublishDate: "2026-07-23",
  NotamDate: "0001-01-01 00:00"
}];`)
const start = Date.parse('2026-09-02T08:00:00Z')
const end = Date.parse('2026-09-30T16:00:00Z')

test('客户信息只解析数据，不执行脚本', () => {
  assert.equal(sample.DataVersion, '2026-09.V1')
  assert.throws(() => parseCustomer('var Customers = []'))
  assert.throws(() => parseCustomer('var Customers = [{DataVersion: alert(1)}]'))
  assert.throws(() => parseCustomer('var Customers = [{DataVersion: "1"}]; alert(1)'))
})

test('日期使用北京时间，截止边界只改变提示', () => {
  assert.equal(beijing(sample.EffectiveDate, true), start)
  assert.equal(beijing(sample.Deadline), end)
  assert.equal(validity(sample, start - 1), '尚未生效')
  assert.equal(validity(sample, start), '有效期内')
  assert.equal(validity(sample, end - 1), '有效期内')
  assert.equal(validity(sample, end), '已到截止日期')
  for (const Deadline of [undefined, '2026-09-31 00:00:00', '2026-01-01 00:00:00']) {
    assert.equal(validity({ ...sample, Deadline }, end), '有效期未知')
  }
})

test('按年、月和修订号数值比较，不猜测未知格式', () => {
  assert.equal(compareVersions('2026-09.V10', '2026-09.V2'), 1)
  assert.equal(compareVersions('2026-09.V10', '2026-10.V1'), -1)
  assert.equal(compareVersions('2027-01.V1', '2026-12.V10'), 1)
  assert.equal(compareVersions('unknown', sample.DataVersion), null)
})

test('到期与发布新版相互独立，离线不误报暂无新版', () => {
  assert.equal(notice(sample, sample.DataVersion, end), '已到截止日期，暂无新版本')
  assert.equal(notice(sample, '', end), '已到截止日期，请联网检查更新')
  assert.equal(notice(sample, '2026-09.V2', end), '已到截止日期，有新版本可下载')
  assert.equal(notice(sample, '2026-10.V1', start), '有效期内，有新版本可下载')
  assert.equal(notice(sample, '2026-08.V1', end), '已到截止日期，线上版本低于本地')
})
