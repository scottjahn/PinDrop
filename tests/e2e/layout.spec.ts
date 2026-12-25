import { expect, type Page, test } from '@playwright/test';

/** The colour strength of the pixel in the middle of the canvas: 255 once the board is drawn. */
function middlePixel(page: Page): Promise<number | undefined> {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    return canvas.getContext('2d')!.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data[3];
  });
}

for (const [screen, address] of [['a level with a hint', '#3'], ['the last level', '#10'], ['the physics test', '#test']]) {
  test(`everything fits, sharp and without scrolling: ${screen}`, async ({ page }) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });

    await page.goto(`./${address}`);
    // Fonts differ between devices, so use one of the widest there is.
    await page.addStyleTag({ content: "* { font-family: Verdana, 'DejaVu Sans' !important; }" });
    await expect(page.getByRole('status')).toHaveText('Offline ready');
    await expect.poll(() => middlePixel(page)).toBe(255);

    const layout = await page.evaluate(() => {
      const canvas = document.querySelector('canvas')!;
      const box = canvas.getBoundingClientRect();
      return {
        outside: [...document.querySelectorAll('body *:not(option)')]
          .filter((element) => element.checkVisibility())
          .filter((element) => {
            const { left, top, right, bottom } = element.getBoundingClientRect();
            return left < 0 || top < 0 || right > innerWidth + 0.5 || bottom > innerHeight + 0.5;
          })
          .map((element) => element.id || element.tagName),
        heightShare: box.height / innerHeight,
        sharpness: canvas.width / box.width / devicePixelRatio,
      };
    });
    expect(layout.outside).toEqual([]);
    expect(layout.heightShare).toBeGreaterThan(0.7);
    expect(layout.sharpness).toBeCloseTo(1, 1);
    expect(problems).toEqual([]);
  });
}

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
