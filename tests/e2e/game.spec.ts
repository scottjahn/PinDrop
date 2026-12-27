import { expect, test } from '@playwright/test';
import { checkLevel } from '../../src/levels/checkLevel.ts';
import { LEVELS } from '../../src/levels/levels.ts';
import { loadPhysics } from '../../src/sim/simulation.ts';
import { ringInPlace, tapPin } from './board.ts';

test.beforeAll(loadPhysics);

LEVELS.forEach((level, i) => {
  test(`level ${i + 1} is won by tapping its pins in order`, async ({ page }) => {
    const { pulled, pullTicks, ticks: end } = checkLevel(level).solution!.shortest!;

    await page.goto(`./#${i + 1}`);
    await expect.poll(() => ringInPlace(page, level.pins[pulled[0]!]!)).toBe(true);
    for (const [turn, pin] of pulled.entries()) {
      // As long as the balls took to settle in the simulation, and a little more.
      const ticks = pullTicks[turn]! - (pullTicks[turn - 1] ?? 0);
      await page.waitForTimeout((ticks / 60) * 1000 + 500);
      await tapPin(page, level.pins[pin]!);
    }

    const last = i === LEVELS.length - 1;
    const timeout = ((end - pullTicks.at(-1)!) / 60) * 1000 + 5000;
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(
      last ? 'You finished them all!' : 'You did it!',
      { timeout },
    );
    await page.getByRole('button', { name: last ? 'Play from the start' : 'Next level' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Level ${last ? 1 : i + 2}`);
    await expect(page.locator('#result')).toBeHidden();
  });
});

test('a grey ball in the cup loses, and the level can be tried again', async ({ page }) => {
  const [colour, grey] = LEVELS[2]!.pins;
  await page.goto('./#3');
  await expect.poll(() => ringInPlace(page, grey!)).toBe(true);
  await tapPin(page, grey!);
  await expect(page.getByRole('heading', { name: 'Not this time' })).toBeVisible();
  await expect(page.locator('#result-text')).toContainText('grey');

  // Nothing more can be pulled once it is over.
  await tapPin(page, colour!);
  await page.waitForTimeout(400);
  expect(await ringInPlace(page, colour!)).toBe(true);

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => ringInPlace(page, grey!)).toBe(true);
  await expect(page.locator('#counts')).toHaveText('0 / 28');
});

test('losing too many balls ends the level', async ({ page }) => {
  await page.goto('./#6');
  await expect.poll(() => ringInPlace(page, LEVELS[5]!.pins[0]!)).toBe(true);
  await tapPin(page, LEVELS[5]!.pins[0]!);
  await expect(page.locator('#result-text')).toContainText('Too few balls');
});

test('a blocked pin stays where it is until the way is clear', async ({ page }) => {
  const [coloured, , lock] = LEVELS[14]!.pins;
  await page.goto('./#15');
  await expect.poll(() => ringInPlace(page, coloured!)).toBe(true);
  await tapPin(page, coloured!);
  await page.waitForTimeout(600);
  expect(await ringInPlace(page, coloured!)).toBe(true);
  await tapPin(page, lock!);
  await expect.poll(() => ringInPlace(page, lock!)).toBe(false);
  await tapPin(page, coloured!);
  await expect.poll(() => ringInPlace(page, coloured!)).toBe(false);
});

test('a ball in the cup of the other colour loses', async ({ page }) => {
  await page.goto('./#17');
  await expect.poll(() => ringInPlace(page, LEVELS[16]!.pins[0]!)).toBe(true);
  await expect(page.getByRole('img', { name: '0 of 13 balls in the red cup' })).toBeVisible();
  await tapPin(page, LEVELS[16]!.pins[2]!);
  await page.waitForTimeout(700);
  await tapPin(page, LEVELS[16]!.pins[1]!);
  await expect(page.locator('#result-text')).toContainText('other colour');
});

test('the physics test and the game link to each other', async ({ page }) => {
  await page.goto('./#4');
  await page.getByRole('link', { name: 'Physics test' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Physics');
  await expect(page.locator('#stats')).toContainText('fps');
  await page.getByRole('link', { name: 'Back to the game' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Level 1');
});
