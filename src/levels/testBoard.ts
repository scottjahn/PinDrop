import type { Level, Point } from '../sim/level.ts';

/** Room for balls: between two walls, stacked upwards from a floor. */
interface Space {
  readonly left: number;
  readonly right: number;
  readonly floor: number;
  readonly ceiling: number;
}

const SPACES: readonly Space[] = [
  { left: 1.45, right: 7.55, floor: 8.6, ceiling: 6.4 },
  { left: 1.45, right: 7.55, floor: 6.05, ceiling: 3.4 },
  // Open at the top, so any number of balls fits.
  { left: 1.45, right: 7.55, floor: 3.05, ceiling: -Infinity },
];

/**
 * The board for judging and measuring the physics: three chambers of balls above a cup. It is
 * closed all round, so a ball outside it has gone through something solid.
 */
export function makeTestBoard(ballCount: number, ballRadius: number): Level {
  const balls: Point[] = [];
  const gap = ballRadius * 2.04;
  for (const { left, right, floor, ceiling } of SPACES) {
    for (let row = 0; balls.length < ballCount; row++) {
      const y = floor - ballRadius * 1.02 - row * gap;
      if (y - ballRadius < ceiling) break;
      // Alternate rows start further in, so balls rest between the ones below.
      for (let x = left + gap * (row % 2 === 0 ? 0.55 : 1); x + ballRadius < right; x += gap) {
        if (balls.length < ballCount) balls.push([x, y]);
      }
    }
  }

  return {
    walls: [
      [[0.15, -40], [0.15, 15.85], [8.85, 15.85], [8.85, -40]],
      [[1.3, -40], [1.3, 8.6], [3.5, 10.6], [3.5, 11.4]],
      [[7.7, -40], [7.7, 8.6], [5.5, 10.6], [5.5, 11.4]],
    ],
    cup: [[2.3, 12.6], [2.7, 15.4], [6.3, 15.4], [6.7, 12.6]],
    pins: [
      { tip: [1.5, 3.2], handle: [8.25, 3.2] },
      { tip: [7.5, 6.2], handle: [0.75, 6.2] },
      { tip: [3.6, 11], handle: [6.7, 11] },
    ],
    balls,
  };
}
