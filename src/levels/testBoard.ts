import { type Layout, layOutPile, type Pile } from '../sim/level.ts';

const CHAMBERS = [
  { left: 1.45, right: 7.55, floor: 8.6, ceiling: 6.4 },
  { left: 1.45, right: 7.55, floor: 6.05, ceiling: 3.4 },
  // Open at the top, so any number of balls fits.
  { left: 1.45, right: 7.55, floor: 3.05, ceiling: -Infinity },
] as const;

/**
 * The board for judging and measuring the physics: three chambers of balls above a cup. It is
 * closed all round, so a ball outside it has gone through something solid.
 */
export function makeTestBoard(ballCount: number, ballRadius: number): Layout {
  const piles: Pile[] = [];
  let left = ballCount;
  for (const { ceiling, ...space } of CHAMBERS) {
    const fits = layOutPile({ ...space, count: left }, ballRadius).filter(([, y]) => y - ballRadius >= ceiling);
    piles.push({ ...space, count: fits.length });
    left -= fits.length;
  }

  return {
    walls: [
      [[0.15, -40], [0.15, 15.85], [8.85, 15.85], [8.85, -40]],
      [[1.3, -40], [1.3, 8.6], [3.5, 10.6], [3.5, 11.4]],
      [[7.7, -40], [7.7, 8.6], [5.5, 10.6], [5.5, 11.4]],
    ],
    cups: [{ outline: [[2.3, 12.6], [2.7, 15.4], [6.3, 15.4], [6.7, 12.6]], target: 1 }],
    pins: [
      { tip: [1.5, 3.2], handle: [8.25, 3.2] },
      { tip: [7.5, 6.2], handle: [0.75, 6.2] },
      { tip: [3.6, 11], handle: [6.7, 11] },
    ],
    piles,
  };
}
