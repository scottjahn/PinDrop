import { defineConfig } from '@playwright/test';

const PORT = 4173;

// Runs against the built game in dist/, so run `npm run build` first.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  // Most tests spend their time waiting for balls to settle, so they can share a processor.
  workers: process.env.CI ? undefined : 8,
  forbidOnly: !!process.env.CI,
  // Levels are played in real time, and GitHub's machines are slower.
  timeout: 45_000,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/PinDrop/`,
    // The Chrome that is already on the machine, both here and on GitHub's runners.
    channel: 'chrome',
  },
  projects: [
    {
      name: 'phone',
      testIgnore: 'editor.spec.ts',
      use: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, hasTouch: true, isMobile: true },
    },
    {
      name: 'small-phone',
      testMatch: 'layout.spec.ts',
      use: { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
    },
    {
      name: 'desktop',
      testMatch: ['layout.spec.ts', 'editor.spec.ts', 'menus.spec.ts'],
      use: { viewport: { width: 1366, height: 768 } },
    },
  ],
  webServer: {
    command: `npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/PinDrop/`,
  },
});
