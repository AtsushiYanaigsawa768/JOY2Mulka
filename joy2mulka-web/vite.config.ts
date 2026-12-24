import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Build only: the dev server needs inline scripts and a websocket
const csp: Plugin = {
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'",
      },
      injectTo: 'head-prepend',
    },
  ],
}

export default defineConfig({
  plugins: [react(), csp],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Ensure build completes properly
    reportCompressedSize: false,
    chunkSizeWarningLimit: 1000,
  },
  logLevel: 'info',
})
