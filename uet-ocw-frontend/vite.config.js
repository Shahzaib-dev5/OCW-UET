import { readFileSync } from 'node:fs'
import { cp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const require = createRequire(import.meta.url)
const pdfPackage = require.resolve('pdfjs-dist/package.json')
const pdfAssetDir = `assets/pdfjs-${JSON.parse(readFileSync(pdfPackage, 'utf8')).version}`

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'pdf-preview-assets',
      apply: 'build',
      async writeBundle({ dir }) {
        await Promise.all(['cmaps', 'iccs', 'standard_fonts', 'wasm', 'LICENSE'].map((name) => (
          cp(join(dirname(pdfPackage), name), join(dir, pdfAssetDir, name), { recursive: true })
        )))
      },
    },
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5001',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://127.0.0.1:5001',
        changeOrigin: true,
      },
    },
  },
})
