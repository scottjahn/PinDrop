import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { LEVELS } from '../../src/levels/levels.ts';
import { readLevels } from '../../src/levels/levelFile.ts';
import { levelEditor } from '../../tools/editor/plugin.ts';
import { onScreen } from './board.ts';

let folder: string;
let file: string;
let server: ViteDevServer;

// A dev server that edits a copy, so that tests cannot touch the real levels.
test.beforeEach(async ({ page }) => {
  folder = await mkdtemp(join(tmpdir(), 'pindrop-editor-'));
  file = join(folder, 'levels.json');
  await copyFile('src/levels/levels.json', file);
  server = await createServer({
    configFile: false,
    base: '/PinDrop/',
    cacheDir: join(folder, 'cache'),
    logLevel: 'error',
    server: { port: 0 },
    optimizeDeps: { entries: ['tools/editor/index.html'], include: ['@dimforge/rapier2d-deterministic-compat'] },
    plugins: [levelEditor(file)],
  });
  await server.listen();
  await page.goto(`${server.resolvedUrls!.local[0]!}tools/editor/`);
  await expect(page.locator('#report')).toHaveAttribute('data-state', 'good');
});

test.afterEach(async () => {
  await server.close();
  await rm(folder, { recursive: true, force: true });
});

async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const [start, end] = [await onScreen(page, from), await onScreen(page, to)];
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 5 });
  await page.mouse.up();
}

async function clickBoard(page: Page, at: [number, number]): Promise<void> {
  const spot = await onScreen(page, at);
  await page.mouse.click(spot.x, spot.y);
}

test('a new level can be made, checked, played and saved', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const report = page.locator('#report');

  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Name').fill('Made by a test');
  await expect(report).toContainText('1 of 2 orders win');

  // Move the lower pin and its balls up by one square, then undo and redo it.
  const ring = page.getByLabel('Ring down');
  await drag(page, [4, 9], [4, 8.6]);
  await expect(ring).toHaveValue('8.6');
  await expect(report).toContainText('Pile 2 overlaps pin 2');
  await page.keyboard.press('Control+z');
  await expect(ring).toHaveValue('9');
  await page.keyboard.press('Control+y');
  await expect(ring).toHaveValue('8.6');
  await drag(page, [4, 8.2], [4, 7.8]);
  await expect(report).toContainText('1 of 2 orders win');
  await expect(report).toHaveAttribute('data-state', 'good');

  // Ask for more balls than there are, and it must say that it cannot be won.
  await clickBoard(page, [4.5, 15.4]);
  await page.getByLabel('Target').fill('99');
  await expect(report).toHaveText('It cannot be won');
  await expect(report).toHaveAttribute('data-state', 'bad');
  await page.getByLabel('Target').fill('26');
  await expect(report).toHaveAttribute('data-state', 'good');

  await page.getByRole('button', { name: 'Show solution' }).click();
  await expect(page.locator('#play-state')).toContainText('Won · 32 of 26', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Stop' }).click();

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#message')).toContainText('Saved');
  const saved = readLevels(await readFile(file, 'utf8'));
  expect(saved).toHaveLength(LEVELS.length + 1);
  expect(saved[1]).toMatchObject({ id: 'made-by-a-test', name: 'Made by a test', cups: [{ target: 26 }] });
  expect(saved[1]!.pins[1]).toEqual({ tip: [6.3, 8.6], handle: [1.4, 8.6] });
  expect(problems).toEqual([]);
});

test('every kind of piece can be added', async ({ page }) => {
  const report = page.locator('#report');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByRole('button', { name: 'Lava', exact: true }).click();
  await expect(page.locator('#item-title')).toHaveText('Lava 1');
  await page.getByRole('button', { name: 'Bomb', exact: true }).click();
  await expect(page.locator('#item-title')).toHaveText('Bomb 1');
  for (const kind of ['Bumper', 'Platform', 'Portal']) {
    await page.getByRole('button', { name: kind, exact: true }).click();
    await expect(page.locator('#item-title')).toHaveText(`${kind} 1`);
  }
  await page.getByRole('button', { name: 'Second cup' }).click();
  await expect(page.locator('#item-title')).toHaveText('Cup 2');
  await expect(page.getByLabel('Takes')).toHaveValue('blue');
  await expect(report).toContainText('Pile 1 needs a colour');

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#message')).toContainText('Saved');
  const saved = readLevels(await readFile(file, 'utf8'))[1]!;
  expect([saved.lava?.length, saved.bombs?.length, saved.cups.length]).toEqual([1, 1, 2]);
  expect([saved.bumpers?.length, saved.platforms?.length, saved.portals?.length]).toEqual([1, 1, 1]);
});

test('saving never overwrites changes made outside the editor', async ({ page }) => {
  await page.getByLabel('Name').fill('Mine');
  const theirs = (await readFile(file, 'utf8')).replace('"First drop"', '"Theirs"');
  await writeFile(file, theirs);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#message')).toContainText('has changed since');
  expect(await readFile(file, 'utf8')).toBe(theirs);
});

test('the server refuses what other pages could send', async ({ page }) => {
  const url = `${server.resolvedUrls!.local[0]!}__levels`;
  const before = await readFile(file, 'utf8');
  const { etag } = (await page.request.get(url)).headers();
  const plain = await page.request.put(url, { data: before, headers: { 'Content-Type': 'text/plain', 'If-Match': etag! } });
  expect(plain.status()).toBe(415);
  const broken = await page.request.put(url, { data: '{"levels":[{}]}', headers: { 'Content-Type': 'application/json', 'If-Match': etag! } });
  expect(broken.status()).toBe(400);
  expect(await readFile(file, 'utf8')).toBe(before);
});
