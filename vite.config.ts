import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
declare const process: { env: { VITE_BASE?: string } }

export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react(), tailwindcss(),
    VitePWA({
      strategies: 'injectManifest', srcDir: 'src/components', filename: 'sw.ts',
      registerType: 'autoUpdate', injectRegister: false, includeManifestIcons: false,
      injectManifest: {
        globPatterns: ['**/*.{html,js,css,woff2,woff,ttf,png}'],
        globIgnores: ['**/PowerLab-*-offline.html'],
      },
      manifest: {
        id: './', start_url: './', scope: './',
        description: '交互探索电源变换电路与通讯总线，观察波形、对比拓扑并查阅术语。',
        name: 'PowerLab · LLC & PFC 交互式电源实验室',
        short_name: 'PowerLab', lang: 'zh-CN', display: 'standalone',
        background_color: '#06080F', theme_color: '#06080F',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  build: { rollupOptions: { output: { manualChunks: { katex: ['katex'] } } } },
})
