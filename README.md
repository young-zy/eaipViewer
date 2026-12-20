# eaipViewer

基于 Vue 3、Vite 和 TDesign 的 eAIP 资料阅读器。支持桌面端和移动端浏览 AIP、AMDT、SUPs、AICs 和 NOTAM，阅读 PDF 和 HTML，并按版本管理离线资料。

## 本地运行

建议使用与 [GitHub Actions](.github/workflows/build.yml) 一致的 Node.js 24 和 npm。

1. 从 [中国民航航空情报服务网站](https://www.eaipchina.cn/home/Default) 获取完整 eAIP 资料包并解压。仓库不包含资料。
2. 将资料包中的 `Data/` 目录放到本地的 `public/Data/`，保留原始目录结构。该目录默认未被 Git 忽略，建议先在本地 Git 排除文件中添加 `/public/Data/`，避免误提交资料。已有资料服务器时也可按下表配置。
3. 在项目根目录运行以下命令，打开终端显示的地址。

```sh
npm ci
npm run dev
```

打开 `/Data/Customers.js` 应能看到版本数据，打开 `/Data/JsonPath/AIP.JSON` 应返回目录数组。如果返回了应用首页，请检查资料目录的位置和大小写。

### 环境变量

开发环境读取 `.env.development`，生产构建读取 `.env.production`。本机可使用对应的 `.local` 覆盖文件。修改后重启开发服务器或重新构建。

| 变量 | 用途 |
| --- | --- |
| `VITE_DATA_BASE_URL` | 留空时从本站 `/Data/` 读取。使用其他服务器时填写如 `https://data.example.com` 的地址，末尾不加斜杠或 `/Data`。跨域服务需允许 CORS，离线下载要求资料与页面同源。 |
| `VITE_TURNSTILE_SITE_KEY` | 可选的 Turnstile 公开站点密钥。使用自己的域名部署时替换为对应的 Site Key，留空则仅提供新窗口验证。 |

## 离线阅读

桌面端点击顶部的「离线管理」，移动端从右上角菜单进入。离线功能需要同源资料，以及支持 Service Worker、Cache Storage 和 IndexedDB 的浏览器。生产环境使用 HTTPS，本机可使用 `localhost` 或 `127.0.0.1`。

- **下载资料**。展开线上版本的目录树，可下载单个文件、整个目录或勾选多个目录后点击「下载所选」。使用「仅展示已下载」检查本地内容。
- **自动缓存**。默认关闭。开启后，阅读 PDF 或 HTML 时会尝试保存文件及关联资源。离线前请确认目标文件显示「已缓存」。
- **管理版本**。可切换本地版本阅读，也可多选版本删除。历史版本只能读取已保存的资料，无法从当前线上版本补齐缺失文件。
- **检查更新**。应用读取 `Customers.js` 的 `DataVersion`，按年、月及修订号比较版本，例如 `2026-09.V2` 高于 `2026-09.V1`。`EffectiveDate` 和 `Deadline` 均按北京时间解析。到期且线上仍为同一版本时提示「已到截止日期，暂无新版本」，不会自动删除或锁定资料。

缓存保存在当前浏览器中。清除站点数据会删除本地资料。开发模式不预缓存应用页面，测试断网启动请使用生产构建。

启动时会检查本地 AIP 模板的正文脚本、图片和静态依赖。旧版缓存若缺少必要文件，会显示「部分缓存」。在同一资料版本仍在线时，重新下载对应页面或目录即可补齐，开启自动缓存后也可通过重新阅读补齐。批量下载会复用同一任务内已保存的公共资源。原资料包中 `airport.css` 引用的两个装饰图标 `down.png` 和 `down_hover.png` 返回 404 时，不影响完整性判定。

## 构建与部署

Vite 会将 `public/` 下的全部内容复制到 `dist/`。如果资料单独部署，请在构建前将本地测试资料移出 `public/`，避免覆盖线上版本。此时本地预览需另行提供 `/Data/`。

```sh
npm run lint
npm test
npm run build
npm run check:dist
npm run preview
```

1. 将完整资料包部署到站点根目录，保留 `Data/`。如已在 R2 上存放资料，可直接使用现有目录。
2. 将 `dist/` **里面的文件**发布到同一根目录，覆盖原阅读器文件，保留资料。
3. 确认 `/offline-worker.js` 返回构建生成的 JavaScript。首次联网打开页面，下载一份文件，再断网刷新并打开该文件，检查离线功能。

| 脚本 | 部署方式 |
| --- | --- |
| [offline-worker.js](offline-worker.js) | 浏览器 Service Worker。Vite 在构建时注入版本号和资源列表，发布 `dist/offline-worker.js`。 |
| [workers/turnstile-worker.js](workers/turnstile-worker.js) | 可选的 Cloudflare Worker，负责服务端验证。独立部署到 Cloudflare Workers，不随 `dist/` 发布。 |

### 持续集成与离线测试

[GitHub Actions](.github/workflows/build.yml) 在推送到 `main`、向 `main` 提交拉取请求或手动触发时运行。流程依次执行 ESLint、单元测试、生产构建、构建产物校验和 Chromium 离线测试。全部通过后上传 `dist`，保留 14 天。网站和 Cloudflare Worker 仍需手动部署。

本地完成生产构建后，可运行以下命令复现浏览器测试。测试使用模拟目录和生成的 PDF，检查带有 `Vary: Origin` 响应头时的断网首次阅读和刷新。

```sh
npx playwright-core install --only-shell chromium
npm run test:offline
```

如已安装 Edge，可在 PowerShell 中执行 `$env:PLAYWRIGHT_CHANNEL = 'msedge'`，然后直接运行 `npm run test:offline`。

### 网站更新提示

生产版通过 Service Worker 检查网站构建版本，独立于 `Customers.js` 的资料版本。页面在前台时每 30 分钟检查一次，回到前台或恢复联网时也会检查，间隔至少 1 分钟。新版资源安装完成后会提示刷新，下载、离线管理或安全验证期间会推迟提示。

选择「立即刷新」后，页面会确认新版 Service Worker 已接管再刷新。超时可重试，已下载的资料会保留。选择「暂不刷新」后，当前页面不再提示同一构建。旧标签页仍可读取对应版本的静态资源。

部署时请先上传带哈希的静态资源，再发布同一次构建的 `index.html` 和 `offline-worker.js`。更新检查读取首页的 `data-build`，请保留该属性，避免 CDN 长期缓存首页和 Worker 脚本。确保服务器为 `.js`、`.mjs` 和 `.css` 返回正确的 MIME 类型。构建号不一致或脚本返回 HTML 时，浏览器会停止安装新版并保留旧版。

## Cloudflare Turnstile（可选）

当资料请求返回 `cf-mitigated: challenge` 时，应用暂停下载并显示验证入口。完成验证后会重新检查线上版本。同一版本可继续下载，版本变化则停止旧任务。验证期间请保留原页面，待恢复的任务只保存在内存中。

### 配置浮层验证

1. 创建 [Turnstile Widget](https://developers.cloudflare.com/turnstile/get-started/widget-management/dashboard/)，添加站点主机名，启用 [Pre-clearance](https://developers.cloudflare.com/cloudflare-challenges/concepts/clearance/)，选择能满足现有 WAF 验证要求的等级。将公开的 Site Key 填入前端环境变量并重新构建。
2. 在 Cloudflare Workers 创建 Worker，将 [Worker 源码](workers/turnstile-worker.js) 粘贴到代码编辑器。默认主机名为 `eaip.sinofsx.org`，部署到其他域名时同步修改源码中的 `hostname`。
3. 在 Worker 的 **Settings → Variables and Secrets** 添加类型为 Secret 的 `TURNSTILE_SECRET_KEY`，值为该 Widget 的 Secret Key。仅在服务端保存密钥，切勿写入 `VITE_*`、源码或 Git。
4. 在 **Settings → Domains & Routes** 添加 [Route](https://developers.cloudflare.com/workers/configuration/routing/routes/) `eaip.sinofsx.org/api/turnstile/verify`。使用其他域名时替换主机名。已有 R2 自定义域名可保留原绑定。
5. 检查 WAF 规则，避免对同一主机的 `POST /api/turnstile/verify` 和 `GET /offline-worker.js` 重复发起交互式验证。保留限流和其他访问控制。

### 验证部署

在已部署站点的浏览器控制台运行以下测试。请求使用无效令牌，不需要提供密钥。

```js
const response = await fetch('/api/turnstile/verify', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ token: 'test-token' }),
})
console.log(response.status, response.headers.get('cf-mitigated'), await response.text())
```

| 返回结果 | 检查项 |
| --- | --- |
| `403` 和 JSON 错误 `verification_failed` | 测试令牌被拒绝，符合预期。仍需在浮层完成一次真实验证，确认资料请求恢复。 |
| `cf-mitigated: challenge` 或 HTML 验证页 | 检查验证接口是否仍命中 Challenge 规则。 |
| `404` | 检查 Worker Route 和源码中的主机名。 |
| `500 configuration_error` | 检查 Worker 的 Secret 名称及密钥。 |
| 验证成功后资料仍被拦截 | 检查 Widget 主机名、Pre-clearance 等级和 WAF 规则，也可使用「新窗口验证」。 |
