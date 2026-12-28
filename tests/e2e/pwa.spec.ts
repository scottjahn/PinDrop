import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import { preview } from 'vite';

test('opens with the server gone', async ({ page }) => {
  // A server of its own, so that stopping it cannot disturb other tests.
  const server = await preview({ preview: { port: 0 }, logLevel: 'silent' });
  const url = server.resolvedUrls!.local[0]!;
  try {
    await page.goto(url);
    await expect(page.getByRole('status')).toHaveText('Offline ready');
  } finally {
    await server.close();
  }

  // Prove the server really is unreachable, otherwise the rest shows nothing.
  await expect(fetch(url)).rejects.toThrow();

  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Offline ready');
  await page.getByRole('link', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Level 1' })).toBeVisible();
  await page.waitForTimeout(200);
  const drawn = await page.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    return canvas.getContext('2d')!.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data[3];
  });
  expect(drawn).toBe(255);
});

test('offers a new version, and switches only when asked', async ({ page }) => {
  const site = await mkdtemp(join(tmpdir(), 'pindrop-site-'));
  await cp('dist', site, { recursive: true });
  const server = await preview({ build: { outDir: site }, preview: { port: 0 }, logLevel: 'silent' });
  const edit = async (file: string, from: RegExp, to: string): Promise<void> => {
    const before = await readFile(join(site, file), 'utf8');
    const after = before.replace(from, to);
    expect(after, `nothing to change in ${file}`).not.toBe(before);
    await writeFile(join(site, file), after);
  };

  try {
    await page.goto(server.resolvedUrls!.local[0]!);
    await expect(page.getByRole('status')).toHaveText('Offline ready');
    const update = page.getByRole('button', { name: 'Update' });
    await expect(update).toBeHidden();

    // Publish a "new version": different page, and a cache list that says so.
    await edit('index.html', /<title>PinDrop<\/title>/, '<title>PinDrop Two</title>');
    await edit('sw.js', /(url:"index\.html",revision:")[^"]+/, '$1new-version');

    await page.reload();
    await expect(update).toBeVisible();
    await expect(page).toHaveTitle('PinDrop');

    // Chrome gets the icon shortly after a tap. Doing so all the time makes sure that it is never
    // at a moment that leaves the new version waiting.
    await page.evaluate(() => {
      addEventListener('click', () => {
        for (let time = 0; time <= 100; time += 10) {
          setTimeout(() => void fetch('icons/icon-192.png').catch(() => {}), time);
        }
      });
    });
    await update.click();
    await expect(page).toHaveTitle('PinDrop Two', { timeout: 15_000 });
    await expect(update).toBeHidden();
  } finally {
    await server.close();
    await rm(site, { recursive: true, force: true });
  }
});

test('the only version there is, is not offered as a new one', async ({ page }) => {
  // As in Firefox, which can take a moment to start it on a first visit.
  await page.addInitScript(() => {
    const all = ServiceWorkerRegistration.prototype;
    Object.defineProperty(all, 'waiting', Object.getOwnPropertyDescriptor(all, 'active')!);
    Object.defineProperty(all, 'active', { get: () => null });
  });
  await page.goto('./');
  await expect(page.getByRole('status')).toHaveText('Offline ready');
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Offline ready');
  await page.waitForTimeout(700);
  await expect(page.locator('#update')).toBeHidden();
});

test('Chrome accepts it as an installable app', async ({ baseURL, channel }) => {
  // Chrome refuses to install from a private window, which is what tests normally use.
  const profile = await mkdtemp(join(tmpdir(), 'pindrop-'));
  const context = await chromium.launchPersistentContext(profile, { channel });
  try {
    const page = await context.newPage();
    await page.goto(baseURL!);
    await expect(page.getByRole('status')).toHaveText('Offline ready');

    const devtools = await context.newCDPSession(page);
    const manifest = await devtools.send('Page.getAppManifest');
    expect(manifest.errors).toEqual([]);
    expect(manifest.url).toContain('/PinDrop/');
    const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors');
    expect(installabilityErrors).toEqual([]);

    type Pictures = { src: string; sizes: string }[];
    const { icons, screenshots } = JSON.parse(manifest.data!) as { icons: Pictures; screenshots: Pictures };
    for (const { src, sizes } of [...icons, ...screenshots]) {
      const actual = await page.evaluate(async (address) => {
        const image = new Image();
        image.src = address;
        await image.decode();
        return `${image.naturalWidth}x${image.naturalHeight}`;
      }, new URL(src, manifest.url).href);
      expect(actual, src).toBe(sizes);
    }
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
