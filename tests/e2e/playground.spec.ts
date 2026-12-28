import { expect, test } from '@playwright/test';
import { makeTestBoard } from '../../src/levels/testBoard.ts';
import { onScreen, ringInPlace } from './board.ts';

const { pins } = makeTestBoard(20, 0.2);

test.beforeEach(async ({ page }) => {
  await page.goto('./#test');
  await expect.poll(() => ringInPlace(page, pins[0]!)).toBe(true);
});

test('a tap pulls the pin under it, and only that one', async ({ page }) => {
  const [x, y] = pins[1]!.handle;
  // Slightly off the ring, as fingers are.
  const spot = await onScreen(page, [x + 0.3, y + 0.35]);
  await page.touchscreen.tap(spot.x, spot.y);
  await expect.poll(() => ringInPlace(page, pins[1]!)).toBe(false);
  expect(await ringInPlace(page, pins[0]!)).toBe(true);
  expect(await ringInPlace(page, pins[2]!)).toBe(true);

  await page.getByRole('button', { name: 'Start again' }).click();
  await expect.poll(() => ringInPlace(page, pins[1]!)).toBe(true);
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
  expect(await ringInPlace(page, pins[0]!)).toBe(true);

  await swipe(80);
  await expect.poll(() => ringInPlace(page, pins[0]!)).toBe(false);
});

test('the phone test matches the simulation run in Node', async ({ page }) => {
  await page.getByRole('button', { name: 'Tune' }).click();
  await page.getByRole('button', { name: /phone test/ }).click();
  const result = page.locator('#test-result');
  await expect(result).toContainText('Same result as the PC: yes', { timeout: 18_000 });
  await expect(result).toContainText('Escaped balls: 0');
  console.log(await result.textContent());
});
