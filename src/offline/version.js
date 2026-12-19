// Customer data is an assignment with unquoted keys. Never execute the downloaded script.
export function parseCustomer(source) {
  const literal = source.trim().replace(/^(?:var\s+|window\.)?Customers\s*=\s*/, '').replace(/;\s*$/, '')
  const json = literal.replace(/"(?:\\.|[^"\\])*"|([,{]\s*)(\w+)\s*:|,(\s*[}\]])/g,
    (match, prefix, key, end) => key ? prefix + JSON.stringify(key) + ':' : end || match)
  const [info] = JSON.parse(json)
  if (typeof info?.DataVersion !== 'string' || !info.DataVersion.trim()) throw Error('无有效资料版本')
  const { DataName, DataVersion, PublishDate, EffectiveDate, Deadline, EffectiveShow, IataCode, NotamDate } = info
  return { DataName, DataVersion: DataVersion.trim(), PublishDate, EffectiveDate, Deadline, EffectiveShow, IataCode, NotamDate }
}

export function compareVersions(a, b) {
  if (!a || !b) return null
  if (a === b) return 0
  const parts = value => /^(\d{4})-(0[1-9]|1[0-2])\.V(\d+)$/i.exec(value)?.slice(1).map(Number)
  const x = parts(a)
  const y = parts(b)
  if (!x || !y) return null
  return Math.sign(x[0] - y[0] || x[1] - y[1] || x[2] - y[2]) || null
}

export function beijing(value, compact = false) {
  const pattern = compact ? /^(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/ :
    /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)$/
  const match = pattern.exec(value)
  if (!match) return NaN
  const [year, month, day, hour, minute, second = 0] = match.slice(1).map(Number)
  const wall = Date.UTC(year + (compact ? 2000 : 0), month - 1, day, hour, minute, second)
  const iso = new Date(wall).toISOString()
  const roundTrip = compact ? iso.replace(/\D/g, '').slice(2, 12) : iso.slice(0, 19).replace('T', ' ')
  return roundTrip === value ? wall - 28800000 : NaN
}

export function validity(info, now) {
  const start = beijing(info.EffectiveDate, true)
  const end = beijing(info.Deadline)
  if (!(start < end)) return '有效期未知'
  return now < start ? '尚未生效' : now >= end ? '已到截止日期' : '有效期内'
}

export function notice(info, online, now) {
  const order = compareVersions(online, info.DataVersion)
  const state = validity(info, now)
  const message = !online ? '请联网检查更新' : order === 1 ? '有新版本可下载' :
    order === -1 ? '线上版本低于本地' : order === null ? '版本差异待确认' :
      state === '已到截止日期' ? '暂无新版本' : '当前为最新版本'
  return [state, message].join('，')
}
