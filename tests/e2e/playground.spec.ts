import { expect, type Page, test } from '@playwright/test';
import { makeTestBoard } from '../../src/levels/testBoard.ts';
import { fitBoard } from '../../src/render/viewport.ts';
import type { Point } from '../../src/sim/level.ts';

const { pins } = makeTestBoard(0, 0.2);

/** Where a spot on the board is in the window, in CSS pixels. */
async function onScreen(page: Page, [x, y]: Point): Promise<{ x: number; y: number }> {
  const box = (await page.locator('#board').boundingBox())!;
  const view = fitBoard(box.width, box.height);
  return { x: box.x + view.x + x * view.scale, y: box.y + view.y + y * view.scale };
}

/** Whether the pin's ring is drawn where it started. */
function ringInPlace(page: Page, pin: number): Promise<boolean> {
  const [x, y] = pins[pin]!.handle;
  return onScreen(page, [x, y - 0.4]).then((spot) =>
    page.evaluate(({ x: left, y: top }) => {
      const canvas = document.querySelector('canvas')!;
      const box = canvas.getBoundingClientRect();
      const [red, green, blue] = canvas
        .getContext('2d')!
        .getImageData((left - box.x) * devicePixelRatio, (top - box.y) * devicePixelRatio, 1, 1).data;
      return red! > 200 && green! > 150 && blue! < 160;
    }, spot),
  );
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect.poll(() => ringInPlace(page, 0)).toBe(true);
});

test('a tap pulls the pin under it, and only that one', async ({ page }) => {
  const [x, y] = pins[1]!.handle;
  // Slightly off the ring, as fingers are.
  const spot = await onScreen(page, [x + 0.3, y + 0.35]);
  await page.touchscreen.tap(spot.x, spot.y);
  await expect.poll(() => ringInPlace(page, 1)).toBe(false);
  expect(await ringInPlace(page, 0)).toBe(true);
  expect(await ringInPlace(page, 2)).toBe(true);

  await page.getByRole('button', { name: 'Restart' }).click();
  await expect.poll(() => ringInPlace(page, 1)).toBe(true);
});

test('a swipe pulls a pin only the way it slides', async ({ page }) => {
  const middle = await onScreen(page, [4.5, pins[0]!.tip[1]]);
  const swipe = async (distance: number): Promise<void> => {
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down();
    await page.mouse.move(middle.x + distance, middle.y, { steps: 4 });
    await page.mouse.up();
  };

  await swipe(-80);
  await page.waitForTimeout(500);
  expect(await ringInPlace(page, 0)).toBe(true);

  await swipe(80);
  await expect.poll(() => ringInPlace(page, 0)).toBe(false);
});

test('the phone test matches the simulation run in Node', async ({ page }) => {
  await page.getByRole('button', { name: 'Tune' }).click();
  await page.getByRole('button', { name: /phone test/ }).click();
  const result = page.locator('#test-result');
  await expect(result).toContainText('Same result as the PC: yes', { timeout: 18_000 });
  await expect(result).toContainText('Escaped balls: 0');
  console.log(await result.textContent());
});
