// Takes the pictures that a phone or computer shows before it installs the game. They are also in
// the README. Run `npm run screenshots` after changing how the game looks.
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const OUT = 'public/screenshots';
const PHONE = { viewport: { width: 360, height: 720 }, deviceScaleFactor: 3 };
const DESKTOP = { viewport: { width: 1280, height: 800 } };

const { levels } = JSON.parse(await readFile('src/levels/levels.json', 'utf8'));
const numberOf = (id) => levels.findIndex((level) => level.id === id) + 1;

/** `wait` is how long after the first pull the picture is taken, in milliseconds. */
const PICTURES = [
  { name: 'phone-1', device: PHONE, address: numberOf('all-together'), pull: 1, wait: 620 },
  { name: 'phone-2', device: PHONE, address: 'levels' },
  { name: 'phone-3', device: PHONE, address: numberOf('crossfire') },
  { name: 'desktop', device: DESKTOP, address: numberOf('grand-central') },
];

await mkdir(OUT, { recursive: true });
const server = await preview({ preview: { port: 0 }, logLevel: 'silent' });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const { name, device, address, pull, wait = 0 } of PICTURES) {
    const page = await browser.newPage(device);
    // As if the first few levels were done, so that the list has something to show.
    await page.addInitScript(
      (saved) => localStorage.setItem('pindrop', saved),
      JSON.stringify({ version: 1, best: Object.fromEntries(levels.slice(0, 13).map(({ id }, i) => [id, 22 + ((i * 7) % 13)])) }),
    );
    await page.goto(`${server.resolvedUrls.local[0]}#${address}`);
    // Nobody needs to know which build the pictures are from.
    await page.addStyleTag({ content: '#build { visibility: hidden }' });
    await page.waitForTimeout(1500);
    for (let i = 0; i < (pull ?? 0); i++) await page.keyboard.press('ArrowRight');
    if (pull) await page.keyboard.press('Space');
    await page.waitForTimeout(wait);
    await page.screenshot({ path: `${OUT}/${name}.jpg`, quality: 82 });
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
