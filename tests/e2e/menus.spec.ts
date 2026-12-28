import { expect, type Page, test } from '@playwright/test';
import { LEVELS } from '../../src/levels/levels.ts';
import { named } from '../named.ts';
import { ringInPlace } from './board.ts';

const heading = (page: Page) => page.getByRole('heading', { level: 1 });

/** Pretends that the first few levels are done, before the page opens. */
async function finishFirst(page: Page, count: number): Promise<void> {
  const best = Object.fromEntries(LEVELS.slice(0, count).map(({ id }) => [id, 25]));
  await page.addInitScript((saved) => {
    if (!localStorage.getItem('pindrop')) localStorage.setItem('pindrop', saved);
  }, JSON.stringify({ version: 1, best, settings: { vibration: true } }));
}

test('the back button goes back a screen at a time', async ({ page }) => {
  await page.goto('./');
  await expect(heading(page)).toHaveText('PinDrop');
  await page.getByRole('link', { name: 'Levels' }).click();
  await expect(heading(page)).toHaveText('Levels');
  await page.getByRole('link', { name: /^Level 5,/ }).click();
  await expect(heading(page)).toHaveText('Level 5');

  await page.goBack();
  await expect(heading(page)).toHaveText('Levels');
  await page.goBack();
  await expect(heading(page)).toHaveText('PinDrop');
  await page.goForward();
  await expect(heading(page)).toHaveText('Levels');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(heading(page)).toHaveText('PinDrop');
});

test('leaving a level never leads back into it', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: 'Play', exact: true }).click();
  await expect(heading(page)).toHaveText('Level 1');
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'All levels' }).click();
  await expect(heading(page)).toHaveText('Levels');
  await page.goBack();
  await expect(heading(page)).toHaveText('PinDrop');
});

test('a level opened from its address still has home behind it', async ({ page }) => {
  await page.goto('./#7');
  await expect(heading(page)).toHaveText('Level 7');
  await page.reload();
  await expect(heading(page)).toHaveText('Level 7');
  await page.goBack();
  await expect(heading(page)).toHaveText('PinDrop');
  // An address that leads nowhere is no reason to break.
  await page.goto('./#999');
  await expect(heading(page)).toHaveText('PinDrop');
});

test('pausing stops the balls, and Escape carries on', async ({ page }) => {
  await page.goto('./#1');
  const pin = LEVELS[0]!.pins[0]!;
  await expect.poll(() => ringInPlace(page, pin)).toBe(true);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.waitForTimeout(250);
  await page.keyboard.press('Escape');
  const pause = page.getByRole('dialog', { name: 'Level 1: First drop' });
  await expect(pause).toBeVisible();

  const picture = (): Promise<string> => page.evaluate(() => document.querySelector('canvas')!.toDataURL());
  const before = await picture();
  await page.waitForTimeout(500);
  expect(await picture()).toBe(before);

  await page.keyboard.press('Escape');
  await expect(pause).toBeHidden();
  await expect(page.getByRole('heading', { name: 'You did it!' })).toBeVisible({ timeout: 9000 });
});

test('leaving the app while balls fall pauses, and otherwise does not', async ({ page }) => {
  const hide = (hidden: boolean): Promise<void> =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await page.goto('./#1');
  await expect.poll(() => ringInPlace(page, LEVELS[0]!.pins[0]!)).toBe(true);
  await page.waitForTimeout(2500);
  await hide(true);
  await hide(false);
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await hide(true);
  await hide(false);
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('the game can be played with the keyboard alone, and remembers it', async ({ page }) => {
  await page.goto('./');
  await expect(heading(page)).toHaveText('PinDrop');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('link', { name: 'Play', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('Level 1');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#spoken')).toHaveText('pin 1 of 1');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Next level' })).toBeFocused({ timeout: 9000 });
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('Level 2');

  // Closing the app and opening it again.
  const again = await page.context().newPage();
  await page.close();
  await again.goto('./');
  await expect(again.locator('#progress')).toHaveText(`1 of ${LEVELS.length} levels done`);
  await again.getByRole('link', { name: 'Play level 2' }).focus();
  await again.keyboard.press('ArrowDown');
  await again.keyboard.press('Enter');
  await expect(again.getByRole('link', { name: 'Level 1, First drop, done, best' })).toBeVisible();
  await expect(again.getByRole('link', { name: 'Level 2, Two floors' })).toBeFocused();
  await again.keyboard.press('ArrowLeft');
  await expect(again.getByRole('link', { name: 'Level 1, First drop' })).toBeFocused();
  await again.keyboard.press('Escape');
  await expect(heading(again)).toHaveText('PinDrop');
});

test('levels come in groups that show how much is done', async ({ page }) => {
  await finishFirst(page, 13);
  await page.goto('./#levels');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'First pulls 10 of 10',
    'Bombs and lava 3 of 10',
    'Locks and colours',
    'Bumpers and platforms',
    'Portals',
    'All at once',
    'Lifts and pushers',
    'Contraptions',
  ]);
  await expect(page.locator('#level-list a')).toHaveCount(LEVELS.length);
  await expect(page.locator('#level-list [aria-current]')).toHaveText('14');

  // Far down the list, the next level is still in view.
  await page.evaluate((ids) => {
    localStorage.setItem('pindrop', JSON.stringify({ version: 1, best: Object.fromEntries(ids.map((id) => [id, 25])) }));
  }, LEVELS.slice(0, 77).map(({ id }) => id));
  await page.reload();
  await expect(page.locator('#level-list [aria-current]')).toHaveText('78');
  await expect(page.locator('#level-list [aria-current]')).toBeInViewport({ ratio: 1 });
  // Also when a new version is offered a little later.
  await expect(page.locator('#update')).toBeHidden();
  await page.evaluate(() => (document.getElementById('update')!.hidden = false));
  await expect(page.getByRole('button', { name: 'Update' })).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#level-list [aria-current]')).toBeInViewport({ ratio: 1 });
});

test('the licences can be read, and lead back to the game', async ({ page }) => {
  await page.goto('./#settings');
  await page.getByRole('link', { name: 'Open source licences' }).click();
  await expect(page.getByText('Rapier, the physics engine')).toBeVisible();
  await page.goBack();
  await expect(heading(page)).toHaveText('Settings');
});

test('hints mark the right pin, and say when it is too late', async ({ page }) => {
  await page.goto('./#4');
  await expect.poll(() => ringInPlace(page, LEVELS[3]!.pins[0]!)).toBe(true);
  await page.getByRole('button', { name: 'Hint' }).click();
  await expect(page.locator('#spoken')).toContainText(/Pull pin \d of \d/);

  const { number } = named('after-you');
  await page.goto(`./#${number}`);
  await expect(heading(page)).toHaveText(`Level ${number}`);
  await page.waitForTimeout(1500);
  // The greys, which are lowest, and then a hint while they are still falling.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  await page.keyboard.press('h');
  await expect(page.getByRole('alert')).toHaveText('This can no longer be won. Start again.', { timeout: 1500 });
  await page.keyboard.press('r');
  await expect(page.getByRole('alert')).toBeHidden();
});

test('settings are kept, and progress is only erased after asking', async ({ page }) => {
  await finishFirst(page, 3);
  await page.goto('./#settings');
  const motion = page.getByRole('switch', { name: 'Less motion' });
  await expect(motion).not.toBeChecked();
  await motion.click();
  await page.getByRole('button', { name: 'Erase progress' }).click();
  await page.getByRole('button', { name: 'Keep it' }).click();
  await page.reload();
  await expect(motion).toBeChecked();
  await expect(page.locator('body')).toHaveClass(/less-motion/);

  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('#progress')).toHaveText(`3 of ${LEVELS.length} levels done`);
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Erase progress' }).click();
  await page.getByRole('button', { name: 'Erase', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Erase progress' })).toBeDisabled();
  await expect(motion).toBeChecked();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('link', { name: 'Play', exact: true })).toBeVisible();
});

/** Notes every sound that starts, before the page opens. */
async function countSounds(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const counted = window as unknown as { sounds: number };
    counted.sounds = 0;
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...when) {
      if (this.context.state === 'running') counted.sounds++;
      start.apply(this, when);
    };
  });
  return () => page.evaluate(() => (window as unknown as { sounds: number }).sounds);
}

test('the game makes sounds, until they are turned off', async ({ page }) => {
  const sounds = await countSounds(page);
  await page.goto('./#1');
  await expect.poll(() => ringInPlace(page, LEVELS[0]!.pins[0]!)).toBe(true);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  // The pin, balls that hit things, and the notes of the cup.
  await expect.poll(sounds, { timeout: 6000 }).toBeGreaterThan(10);
  await expect(page.getByRole('heading', { name: 'You did it!' })).toBeVisible({ timeout: 9000 });

  await page.getByRole('button', { name: 'Pause' }).click();
  const quiet = page.getByRole('dialog').getByRole('switch', { name: 'Sound' });
  await expect(quiet).toBeChecked();
  await quiet.click();
  await page.getByRole('button', { name: 'Start again' }).last().click();
  const before = await sounds();
  await page.waitForTimeout(600);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.waitForTimeout(1500);
  expect(await sounds()).toBe(before);

  // The same setting as on the settings screen, and it is kept.
  await page.goto('./#settings');
  await page.reload();
  const sound = page.getByRole('switch', { name: 'Sound' });
  await expect(sound).not.toBeChecked();
  await sound.click();
  await expect(sound).toBeChecked();
  await expect.poll(sounds).toBeGreaterThan(0);
});

test('the device decides about motion until the player does', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./#settings');
  await expect(page.getByRole('switch', { name: 'Less motion' })).toBeChecked();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.getByRole('switch', { name: 'Less motion' })).not.toBeChecked();
});

test('the physics test is in the settings', async ({ page }) => {
  await page.goto('./#settings');
  await page.getByRole('link', { name: 'Physics test' }).click();
  await expect(heading(page)).toHaveText('Physics');
  await expect(page.locator('#stats')).toContainText('fps');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(heading(page)).toHaveText('Settings');
});
