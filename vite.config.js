import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  build: { target: 'es2020' },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png', 'engine/*', 'openings.json'],
      manifest: {
        name: '체스티처',
        short_name: '체스티처',
        description: '체스 티처와 대국하며 실수를 바로 배우는 오프라인 체스 앱',
        lang: 'ko',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#ffffff',
        theme_color: '#ffffff',
        icons: [
          { src: 'icons/teacher-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/teacher-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/teacher-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,json,wasm,bin,onnx,mjs}'],
        maximumFileSizeToCacheInBytes: 50 * 1024 * 1024,
      },
    }),
  ],
});
