import { fileURLToPath } from 'node:url';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { levelEditor } from './tools/editor/plugin.ts';

export default defineConfig({
  // GitHub Pages serves the game from this folder, so dev and preview use it too.
  base: '/PinDrop/',
  define: {
    BUILD_ID: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? 'local'),
  },
  build: {
    // The physics engine is most of the download. In a file of its own, it stays cached when the
    // game around it changes.
    chunkSizeWarningLimit: 4000,
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: 'physics', test: /rapier2d/ }] } },
    },
  },
  plugins: [
    levelEditor(fileURLToPath(new URL('src/levels/levels.json', import.meta.url))),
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
        // Files over the limit are left out of offline play, and the physics engine is 3.4 MB.
        maximumFileSizeToCacheInBytes: 5_000_000,
      },
    }),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts'],
  },
});
