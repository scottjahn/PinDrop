import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { levelEditor } from './tools/editor/plugin.ts';

const { version } = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  // GitHub Pages serves the game from this folder, so dev and preview use it too.
  base: '/PinDrop/',
  define: {
    VERSION: JSON.stringify(version),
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
        display: 'fullscreen',
        orientation: 'portrait',
        theme_color: '#10242b',
        background_color: '#10242b',
        categories: ['games', 'puzzle'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Shown when the game is about to be installed. See tools/screenshots.mjs.
        screenshots: [
          ...['Pull the pins in the right order', 'Eighty levels in eight groups', 'Bombs, lava, portals and more'].map(
            (label, i) => ({
              src: `screenshots/phone-${i + 1}.jpg`,
              sizes: '1080x2160',
              type: 'image/jpeg',
              form_factor: 'narrow' as const,
              label,
            }),
          ),
          {
            src: 'screenshots/desktop.jpg',
            sizes: '1280x800',
            type: 'image/jpeg',
            form_factor: 'wide',
            label: 'Plays on a computer too',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,txt,woff2}'],
        cleanupOutdatedCaches: true,
        // Files over the limit are left out of offline play, and the physics engine is 3.4 MB.
        maximumFileSizeToCacheInBytes: 5_000_000,
      },
    }),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts'],
    // The biggest levels have a hundred ways to play them, and other work may be going on too.
    testTimeout: 30_000,
  },
});
