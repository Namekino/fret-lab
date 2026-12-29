import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/vexflow/'))
            return id.endsWith('_glyphs.js') ? 'notation-glyphs' : 'notation'
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['logo.svg', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'FRET LAB – 指板と五線譜',
        short_name: 'FRET LAB',
        lang: 'ja',
        display: 'standalone',
        theme_color: '#202124',
        background_color: '#202124',
        start_url: './',
        icons: [192, 512].map((size) => ({
          src: 'icon-' + size + '.png',
          sizes: size + 'x' + size,
          type: 'image/png',
        })),
      },
    }),
  ],
})
