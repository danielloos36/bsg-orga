import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Pfad, unter dem die App auf GitHub Pages liegt: https://<user>.github.io/bsg-orga/
const base = process.env.BASE_PATH || '/bsg-orga/'

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'icon.svg'],
      // Push-Benachrichtigungen (Anzeigen und Antippen), siehe public/push-sw.js
      workbox: { importScripts: ['push-sw.js'] },
      manifest: {
        name: 'BSG Orga',
        short_name: 'BSG',
        description: 'Aufgaben, Termine, Songs und Notizen für BSG',
        lang: 'de',
        theme_color: '#fbf7e6',
        background_color: '#fbf7e6',
        display: 'standalone',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
