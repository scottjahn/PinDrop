import { beforeAll, describe, expect, it } from 'vitest';
import { LEVELS } from '../../src/levels/levels.ts';
import { playEveryOrder } from '../../src/levels/orders.ts';
import { BOARD } from '../../src/sim/board.ts';
import { CUP_RADIUS, layOutPile, PIN_RADIUS, type Point, WALL_RADIUS } from '../../src/sim/level.ts';
import { loadPhysics } from '../../src/sim/simulation.ts';
import { DEFAULT_TUNING } from '../../src/sim/tuning.ts';

beforeAll(loadPhysics);

function gapToLine([x, y]: Point, [x1, y1]: Point, [x2, y2]: Point): number {
  const [dx, dy] = [x2 - x1, y2 - y1];
  const along = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - x1 - dx * along, y - y1 - dy * along);
}

/** Levels 1 and 2 teach the controls, so nothing the player does can lose them. */
const CANNOT_LOSE = 2;

describe.each(LEVELS.map((level, i) => ({ number: i + 1, level })))('level $number, $level.name', ({ number, level }) => {
  it('starts with every ball clear of walls, pins and other balls', () => {
    const { ballRadius } = DEFAULT_TUNING;
    const balls = level.piles.flatMap((pile) => layOutPile(pile, ballRadius));
    const solids = [
      ...level.walls.map((points) => ({ points, radius: WALL_RADIUS })),
      { points: level.cup, radius: CUP_RADIUS },
      ...level.pins.map(({ tip, handle }) => ({ points: [tip, handle], radius: PIN_RADIUS })),
    ].flatMap(({ points, radius }) => points.slice(1).map((to, i) => ({ from: points[i]!, to, radius })));

    balls.forEach((ball, i) => {
      const where = `ball ${i} at ${ball.map((n) => n.toFixed(2)).join(', ')}`;
      for (const { from, to, radius } of solids) {
        expect(gapToLine(ball, from, to), `${where} and ${from} to ${to}`).toBeGreaterThan(ballRadius + radius - 0.001);
      }
      for (const other of balls.slice(i + 1)) {
        expect(Math.hypot(ball[0] - other[0], ball[1] - other[1]), where).toBeGreaterThan(ballRadius * 2 - 0.001);
      }
    });
  });

  it('keeps every pin and its ring on the board', () => {
    for (const [x, y] of level.pins.flatMap(({ tip, handle }) => [tip, handle])) {
      expect(x).toBeGreaterThanOrEqual(0.4);
      expect(x).toBeLessThanOrEqual(BOARD.width - 0.4);
      expect(y).toBeGreaterThanOrEqual(0.4);
    }
  });

  it('can be won by waiting between pulls, with balls to spare, and never gets stuck', () => {
    const endings = playEveryOrder(level);
    const wins = endings.filter(({ outcome }) => outcome === 'won');
    expect(wins.length).toBeGreaterThan(0);
    expect(endings.map(({ outcome }) => outcome)).not.toContain('playing');
    for (const { inCup } of wins) expect(inCup).toBeGreaterThanOrEqual(level.target + 2);

    if (number <= CANNOT_LOSE) expect(wins).toHaveLength(endings.length);
    else expect(wins.length).toBeLessThan(endings.length);
  });
});
