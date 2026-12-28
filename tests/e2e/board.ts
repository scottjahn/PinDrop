import type { Page } from '@playwright/test';
import { fitBoard } from '../../src/render/viewport.ts';
import type { PinSpec, Point } from '../../src/sim/level.ts';

/** Where a spot on the board is in the window, in CSS pixels. */
export async function onScreen(page: Page, [x, y]: Point): Promise<{ x: number; y: number }> {
  const box = (await page.locator('#board').boundingBox())!;
  const view = fitBoard(box.width, box.height);
  return { x: box.x + view.x + x * view.scale, y: box.y + view.y + y * view.scale };
}

export async function tapPin(page: Page, { handle }: PinSpec): Promise<void> {
  const spot = await onScreen(page, handle);
  await page.touchscreen.tap(spot.x, spot.y);
}

/** Whether the pin's ring is drawn where it started. */
export async function ringInPlace(page: Page, { handle: [x, y] }: PinSpec): Promise<boolean> {
  // The game may still be loading.
  if (!(await page.locator('#board').isVisible())) return false;
  const spot = await onScreen(page, [x, y - 0.4]);
  return page.evaluate(({ x: left, y: top }) => {
    const canvas = document.querySelector('canvas')!;
    const box = canvas.getBoundingClientRect();
    const [red, green, blue] = canvas
      .getContext('2d')!
      .getImageData((left - box.x) * devicePixelRatio, (top - box.y) * devicePixelRatio, 1, 1).data;
    return red! > 200 && green! > 150 && blue! < 160;
  }, spot);
}
