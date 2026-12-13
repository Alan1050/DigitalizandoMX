import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { generatePosServiceWorker } from './scripts/pwa-service-worker.mjs'

const precacheServiceWorker = (): Plugin => ({
  name: 'digitalizandomx-pos-service-worker',
  generateBundle(_options, bundle) {
    const staticFiles = Object.values(bundle)
      .filter((entry) => typeof entry.fileName === 'string')
      .map((entry) => entry.fileName!)
      .filter((file) => /\.(?:css|js|woff2?|ttf|otf)$/.test(file))
      .map((file) => `/${file}`)
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: generatePosServiceWorker(staticFiles) })
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), precacheServiceWorker()],
})
