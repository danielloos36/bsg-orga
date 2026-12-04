import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Hintergrund in Markenfarbe Pink, damit die Icons nicht transparent/weiß aufgefüllt werden
const pink = { background: '#DD9DBE' }

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, padding: 0, resizeOptions: pink },
    apple: { ...minimal2023Preset.apple, padding: 0, resizeOptions: pink },
  },
  images: ['public/icon.svg'],
})
