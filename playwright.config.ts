import { defineConfig, type Project } from '@playwright/test';

const PORT = 4173;
/** Chrome by default. BROWSER=msedge or BROWSER=firefox runs the same tests in another one. */
const browser = process.env.BROWSER ?? 'chrome';

const projects: Project[] = [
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
];

/** Firefox cannot pretend to be a phone, but it can be tapped. */
const firefox: Project = {
  name: 'firefox',
  testMatch: ['game.spec.ts', 'layout.spec.ts', 'menus.spec.ts'],
  use: { viewport: { width: 1366, height: 768 }, hasTouch: true },
};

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
    // The browser that is already on the machine, both here and on GitHub's runners. Only Firefox
    // has to be a special one: npx playwright install firefox
    ...(browser === 'firefox' ? { browserName: browser } : { channel: browser }),
  },
  projects: browser === 'firefox' ? [firefox] : projects,
  webServer: {
    command: `npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/PinDrop/`,
  },
});
