import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkLevel } from '../../src/levels/checkLevel.ts';
import { readLevels, writeLevels } from '../../src/levels/levelFile.ts';
import { GROUP_SIZE, GROUPS } from '../../src/levels/levels.ts';
import type { Level } from '../../src/sim/level.ts';
import { loadPhysics } from '../../src/sim/simulation.ts';

beforeAll(loadPhysics);

const text = readFileSync('src/levels/levels.json', 'utf8').replaceAll('\r\n', '\n');
const levels = readLevels(text);

describe('levels.json', () => {
  it('is laid out the way the editor saves it', () => {
    expect(writeLevels(levels)).toBe(text);
  });

  it('fills every group', () => {
    expect(levels).toHaveLength(GROUPS.length * GROUP_SIZE);
  });

  it('still has every level that players may have finished', () => {
    const released =
      'first-drop two-floors a-touch-of-colour leave-it-be through-the-door trapdoor sandwich meeting-point ' +
      'the-bridge all-together short-fuse send-a-few clean-sweep two-birds hot-floor hot-and-cold ' +
      'stepping-stones defused fire-escape boiling-point after-you in-the-way dead-bolt knock-on red-and-blue ' +
      'middleman paint-job swap-sides sorting-office strict-order bounce-house bumper-to-bumper pinball ' +
      'dodgems side-step moving-floor taking-turns bomb-disposal odd-and-even musical-chairs over-there ' +
      'inside-job hot-line special-delivery two-doors crossing-over shortcut revolving-door change-here ' +
      'grand-central relay-race domino-day round-the-houses crossfire perfect-storm clockwork tug-of-war ' +
      'rush-hour cats-cradle last-drop';
    expect(levels.map(({ id }) => id)).toEqual(expect.arrayContaining(released.split(' ')));
  });

  it.each(levels.map((level, i) => ({ number: i + 1, level })))('level $number, $level.name, has no problems', ({ level }) => {
    expect(checkLevel(level).problems).toEqual([]);
  });
});

describe('checkLevel', () => {
  const good = levels[2]!;
  const cup = good.cups[0]!;
  const problemsWith = (changes: Partial<Level>): readonly string[] => checkLevel({ ...good, ...changes }).problems;

  it('rejects a level that cannot be won', () => {
    // More balls wanted than there are.
    expect(problemsWith({ cups: [{ ...cup, target: 40 }] })).toEqual(['It cannot be won']);
    // The coloured balls sit under the grey ones, so grey always gets in.
    expect(problemsWith({ piles: good.piles.map((pile) => ({ ...pile, grey: true })) })).toEqual(['It cannot be won']);
    // The cup is not under the balls.
    expect(problemsWith({ cups: [{ ...cup, outline: cup.outline.map(([x, y]) => [x + 4.4, y]) }] })).toEqual(['It cannot be won']);
  });

  it('rejects a level where every order wins, unless it says so', () => {
    const piles = good.piles.map((pile) => ({ ...pile, grey: false }));
    expect(problemsWith({ piles })).toEqual(['Every order wins, so there is no puzzle']);
    expect(problemsWith({ piles, cannotLose: true })).toEqual([]);
    expect(problemsWith({ cannotLose: true })).toEqual(['It can be lost, but is marked as one that cannot']);
  });

  it('rejects a win that leaves no balls to spare', () => {
    expect(problemsWith({ cups: [{ ...cup, target: 32 }] })).toEqual(['A win can land only 32 balls. Set the target to 30 or less']);
  });

  it('wants colours to add up when there are two cups', () => {
    const red = { ...cup, colour: 'red' } as const;
    expect(problemsWith({ cups: [red, cup] })).toEqual(['Each cup needs a colour of its own']);
    expect(problemsWith({ cups: [red, red] })).toEqual(['Each cup needs a colour of its own']);
    expect(problemsWith({ cups: [red] })).toEqual(['Pile 1 needs a colour, because the cups have them']);
  });

  it('keeps lava and bombs away from the balls', () => {
    expect(problemsWith({ lava: [[[3, 4.4], [5, 4.4]]], bombs: [[4.5, 8]] })).toEqual([
      'Pile 1 overlaps lava 1',
      'Pile 2 overlaps bomb 1',
    ]);
  });

  it('checks bumpers, platforms and portals too', () => {
    expect(problemsWith({ bumpers: [[4.5, 4]], platforms: [{ ends: [[3, 8], [5, 8]], shift: [1, 0] }], portals: [[[1, 1], [2, 1]]] })).toEqual([
      'The ends of portal 1 are too close together',
      'Pile 1 overlaps bumper 1',
      'Pile 2 overlaps platform 1',
    ]);
  });

  it('names what overlaps or sticks out, and does not try to play it', () => {
    const { pins, piles } = good;
    const report = checkLevel({
      ...good,
      pins: [pins[0]!, { tip: [6.3, 9], handle: [0.1, 9] }],
      piles: [{ ...piles[0]!, floor: 5.2 }, piles[1]!],
    });
    expect(report.problems).toEqual(['Pin 2 sticks out of the board', 'Pile 1 overlaps pin 1']);
    expect(report.solution).toBeUndefined();
  });
});

/** The level file with something changed in level 6. */
function broken(change: (level: Record<string, unknown>) => void): string {
  const file = JSON.parse(text) as { levels: Record<string, unknown>[] };
  change(file.levels[5]!);
  return JSON.stringify(file);
}

describe('readLevels', () => {

  it.each<[string, (level: Record<string, unknown>) => void, string]>([
    ['a missing field', (level) => delete (level.cups as { target?: number }[])[0]!.target, 'Level "Trapdoor": cups[0].target must be a whole number above 0'],
    ['a colour that does not exist', (level) => ((level.piles as { colour: string }[])[0]!.colour = 'pink'), 'Level "Trapdoor": piles[0].colour must be "red" or "blue"'],
    ['a misspelt field', (level) => (level.targt = 3), 'Level "Trapdoor": has an unknown field "targt"'],
    ['a bad point', (level) => ((level.pins as { tip: unknown }[])[1]!.tip = [4, 'x']), 'Level "Trapdoor": pins[1].tip must be a point, such as [4.5, 8]'],
    ['a repeated id', (level) => (level.id = 'first-drop'), 'Level "Trapdoor": id "first-drop" is already used by another level'],
    ['a wrong type', (level) => (level.walls = 'none'), 'Level "Trapdoor": walls must be a list'],
  ])('explains %s', (_name, change, problem) => {
    expect(() => readLevels(broken(change))).toThrow(problem);
  });

  it('lists every problem at once', () => {
    const text6 = broken((level) => Object.assign(level, { walls: 0, name: '', cups: [] }));
    for (const problem of ['name must be', 'walls must be', 'cups must have at least 1']) {
      expect(() => readLevels(text6)).toThrow(problem);
    }
  });

  it('explains a file that is not JSON', () => {
    expect(() => readLevels('{ "levels": [')).toThrow('not valid JSON');
  });
});
