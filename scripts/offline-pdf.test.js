import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

test('PDF renders on first offline open and after offline reload with Vary: Origin', { timeout: 60000 }, async t => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined })
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  await page.setContent('<p>Offline document</p>')
  const pdf = await page.pdf()
  const server = await preview({
    configFile: false,
    preview: { host: '127.0.0.1', port: 0, headers: { Vary: 'Origin' } },
    plugins: [{
      name: 'offline-fixture',
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/Data/Customers.js') {
            return res.end('var Customers = [{DataVersion:"2099-01.V1",EffectiveDate:"2501010000",Deadline:"2099-02-01 00:00:00"}]')
          }
          if (req.url.startsWith('/Data/JsonPath/')) {
            const rows = req.url.endsWith('/AIP.JSON') ? [{ id: 1, name: 'PDF', pdfPath: '/Data/test.pdf' }] : []
            return res.end(JSON.stringify(rows))
          }
          if (req.url === '/Data/test.pdf') {
            res.setHeader('Content-Type', 'application/pdf')
            return res.end(pdf)
          }
          next()
        })
      },
    }],
  })
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  const styles = []
  page.on('response', response => {
    if (/\/pdfViewer-.*\.css$/.test(response.url())) styles.push(response)
  })
  await page.goto(origin + '/#/AIP')
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await page.getByText('离线管理', { exact: true }).filter({ visible: true }).click()
  const manager = page.locator('.manager')
  await manager.getByRole('button', { name: '下载全部' }).click()
  await manager.getByText(/下载完成 1 个，失败 0 个/).waitFor()
  await manager.getByRole('button', { name: '关闭', exact: true }).click()
  assert.equal(styles.length, 0, 'Viewer must load lazily')

  await page.context().setOffline(true)
  await page.evaluate(() => { location.hash = '/AIP/1' })
  const rendered = () => page.waitForFunction(() => document.querySelector('.page[data-loaded="true"] canvas')?.width > 0)
  await rendered()
  assert.ok(styles.some(response => response.ok() && response.fromServiceWorker()))
  await page.reload()
  await rendered()
})
