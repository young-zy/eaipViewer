import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import { mobileQuery } from './src/util/viewport.js'
import { viteStaticCopy } from 'vite-plugin-static-copy'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import AutoImport from 'unplugin-auto-import/vite';
import Components from 'unplugin-vue-components/vite';
import { TDesignResolver } from "unplugin-vue-components/resolvers";

const buildId = Date.now()

// https://vite.dev/config/
export default defineConfig({
  base: '',
  define: { __EAIP_BUILD_ID__: JSON.stringify(buildId) },
  plugins: [
    // Both TDesign libraries use .t-* classes, including popups mounted on body.
    {
      name: 'tdesign-viewport-styles',
      enforce: 'pre',
      transform(code, id) {
        if (!id.endsWith('.css')) return
        const mobile = id.includes('/tdesign-mobile-vue/')
        if (!mobile && !id.includes('/tdesign-vue-next/')) return
        const query = mobile ? mobileQuery : 'not ' + mobileQuery
        return '@media ' + query + ' {\n' + code + '\n}'
      },
    },
    viteStaticCopy({
      targets: ['cmaps', 'standard_fonts', 'wasm', 'iccs', 'web/images'].map(folder => ({
        src: 'node_modules/pdfjs-dist/' + folder,
        dest: 'pdfjs',
        rename: { stripBase: folder === 'web/images' ? 3 : 2 },
      })),
    }),
    {
      name: 'eaip-offline',
      apply: 'build',
      enforce: 'post',
      transformIndexHtml(html) {
        return html.replace('<html ', '<html data-build="' + buildId + '" ')
      },
      generateBundle(_, bundle) {
        const assets = ['index.html', ...Object.keys(bundle).filter(name => name.startsWith('assets/'))]
        const worker = readFileSync(new URL('./offline-worker.js', import.meta.url), 'utf8')
        this.emitFile({ type: 'asset', fileName: 'offline-worker.js', source:
          'const BUILD_ID=' + buildId + ', ASSETS=' + JSON.stringify(assets) + '\n' + worker })
      },
    },
    vue(),
    vueDevTools(),
    AutoImport({
      resolvers: [TDesignResolver({
        library: 'vue-next'
      })],
    }),
    Components({
      resolvers: [TDesignResolver({
        library: 'vue-next'
      })],
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  }
})
