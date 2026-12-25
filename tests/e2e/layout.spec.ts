import { expect, test } from '@playwright/test';

test('the board fills the space it has, sharp and without scrolling', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });

  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'PinDrop' })).toBeVisible();

  // The canvas is resized and drawn just after load, so wait for a drawn pixel in the middle.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const canvas = document.querySelector('canvas')!;
        return canvas.getContext('2d')!.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data[3];
      }),
    )
    .toBe(255);

  const layout = await page.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    const box = canvas.getBoundingClientRect();
    return {
      left: box.left,
      top: box.top,
      right: innerWidth - box.right,
      bottom: innerHeight - box.bottom,
      heightShare: box.height / innerHeight,
      sharpness: canvas.width / box.width / devicePixelRatio,
      scrolls:
        document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth,
    };
  });

  for (const edge of ['left', 'top', 'right', 'bottom'] as const) {
    expect(layout[edge], edge).toBeGreaterThanOrEqual(0);
  }
  expect(layout.heightShare).toBeGreaterThan(0.75);
  expect(layout.sharpness).toBeCloseTo(1, 1);
  expect(layout.scrolls).toBe(false);
  expect(problems).toEqual([]);
});

test('the board follows the window when it is resized or rotated', async ({ page }) => {
  await page.goto('./');
  await page.setViewportSize({ width: 800, height: 400 });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const canvas = document.querySelector('canvas')!;
        const box = canvas.getBoundingClientRect();
        return Math.abs(canvas.width / canvas.height - box.width / box.height) < 0.05 && box.bottom <= innerHeight;
      }),
    )
    .toBe(true);
});
