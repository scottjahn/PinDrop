import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // GitHub Pages serves the game from this folder, so dev and preview use it too.
  base: '/PinDrop/',
  define: {
    BUILD_ID: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? 'local'),
  },
  plugins: [
    VitePWA({
      // "prompt" keeps the running version until the player accepts the new one.
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/PinDrop/',
        name: 'PinDrop',
        short_name: 'PinDrop',
        description: 'Pull the pins in the right order and drop the balls in the cup.',
        lang: 'en',
        start_url: '/PinDrop/',
        scope: '/PinDrop/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#10242b',
        background_color: '#10242b',
        categories: ['games', 'puzzle'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts'],
  },
});
