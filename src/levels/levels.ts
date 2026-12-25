import type { Level, Point } from '../sim/level.ts';

/** A cup 4.4 wide at the rim, with its middle at `x`. It holds about 50 balls. */
function cup(x: number): Point[] {
  return [[x - 2.2, 12.4], [x - 1.8, 15.4], [x + 1.8, 15.4], [x + 2.2, 12.4]];
}

export const LEVELS: readonly Level[] = [
  {
    name: 'First drop',
    hint: 'Tap the pin to pull it out',
    target: 22,
    walls: [
      [[2.2, 3], [2.2, 6.5], [3.6, 8.2], [3.6, 9.2]],
      [[6.8, 3], [6.8, 6.5], [5.4, 8.2], [5.4, 9.2]],
    ],
    cup: cup(4.5),
    pins: [{ tip: [3.6, 8.7], handle: [7.4, 8.7] }],
    piles: [{ left: 2.35, right: 6.65, floor: 6.4, count: 26 }],
  },
  {
    name: 'Two floors',
    hint: 'Fill the cup to the number at the top',
    target: 30,
    walls: [
      [[2.6, 1.5], [2.6, 10]],
      [[6.4, 1.5], [6.4, 10]],
    ],
    cup: cup(4.5),
    pins: [
      { tip: [2.7, 5], handle: [7.6, 5] },
      { tip: [6.3, 9], handle: [1.4, 9] },
    ],
    piles: [
      { left: 2.75, right: 6.25, floor: 4.85, count: 18 },
      { left: 2.75, right: 6.25, floor: 8.85, count: 18 },
    ],
  },
  {
    name: 'A touch of colour',
    hint: 'Colour the grey balls before they drop',
    target: 28,
    walls: [
      [[2.6, 1.5], [2.6, 10]],
      [[6.4, 1.5], [6.4, 10]],
    ],
    cup: cup(4.5),
    pins: [
      { tip: [2.7, 5], handle: [7.6, 5] },
      { tip: [6.3, 9], handle: [1.4, 9] },
    ],
    piles: [
      { left: 2.75, right: 6.25, floor: 4.85, count: 16 },
      { left: 2.75, right: 6.25, floor: 8.85, count: 16, grey: true },
    ],
  },
  {
    name: 'Leave it be',
    hint: 'Some pins are best left alone',
    target: 20,
    walls: [
      [[0.6, 2], [0.6, 6], [2.7, 8.3]],
      [[8.4, 2], [8.4, 6], [6.3, 8.3]],
      [[4.5, 2], [4.5, 8.3]],
    ],
    cup: cup(4.5),
    pins: [
      { tip: [4.35, 8.6], handle: [1.2, 8.6] },
      { tip: [4.65, 8.6], handle: [7.8, 8.6] },
    ],
    piles: [
      { left: 0.75, right: 4.35, floor: 5.9, count: 20, grey: true },
      { left: 4.65, right: 8.25, floor: 5.9, count: 24 },
    ],
  },
  {
    name: 'Through the door',
    target: 28,
    walls: [
      [[0.7, 2.5], [0.7, 6], [4.2, 7.9], [5.2, 8.5]],
      [[8.4, 2.5], [8.4, 6.8], [6.9, 8.5]],
    ],
    cup: cup(6.1),
    pins: [
      { tip: [4.2, 7.6], handle: [4.2, 2] },
      { tip: [5.1, 8.8], handle: [8.2, 8.8] },
    ],
    piles: [
      { left: 0.85, right: 4.05, floor: 5.9, count: 18 },
      { left: 4.35, right: 8.25, floor: 6.6, count: 16, grey: true },
    ],
  },
  {
    name: 'Trapdoor',
    target: 20,
    walls: [
      [[0.9, 2], [0.9, 4.9]],
      // The neck stops balls that come down the ramp fast enough to clear the cup.
      [[4.4, 7.4], [5.3, 8], [5.3, 9.2]],
      [[8.3, 3], [8.3, 6.5], [6.9, 8], [6.9, 9.2]],
    ],
    cup: cup(6.3),
    pins: [
      { tip: [4.2, 7.1], handle: [0.45, 5.1] },
      { tip: [4.2, 6.6], handle: [4.2, 1.8] },
    ],
    piles: [{ left: 1.05, right: 4.05, floor: 5, count: 24 }],
  },
  {
    name: 'Sandwich',
    target: 36,
    walls: [
      [[2.6, 0.8], [2.6, 10.4]],
      [[6.4, 0.8], [6.4, 10.4]],
    ],
    cup: cup(4.5),
    pins: [
      { tip: [2.7, 3.4], handle: [7.6, 3.4] },
      { tip: [6.3, 6.4], handle: [1.4, 6.4] },
      { tip: [2.7, 9.4], handle: [7.6, 9.4] },
    ],
    piles: [
      { left: 2.75, right: 6.25, floor: 3.25, count: 14, grey: true },
      { left: 2.75, right: 6.25, floor: 6.25, count: 14 },
      { left: 2.75, right: 6.25, floor: 9.25, count: 14, grey: true },
    ],
  },
  {
    name: 'Meeting point',
    target: 27,
    walls: [
      [[0.6, 1.2], [0.6, 3.6], [2.7, 5.7]],
      [[8.4, 1.2], [8.4, 3.6], [6.3, 5.7]],
      [[4.5, 1.2], [4.5, 5.7]],
      [[2.3, 7], [2.3, 8.6], [3.6, 9.7]],
      [[6.7, 7], [6.7, 8.6], [5.4, 9.7]],
    ],
    cup: cup(4.5),
    pins: [
      { tip: [4.35, 6], handle: [1.2, 6] },
      { tip: [4.65, 6], handle: [7.8, 6] },
      { tip: [3.5, 10], handle: [7.2, 10] },
    ],
    piles: [
      { left: 0.75, right: 4.35, floor: 3.5, count: 16 },
      { left: 4.65, right: 8.25, floor: 3.5, count: 16, grey: true },
    ],
  },
  {
    name: 'The bridge',
    target: 21,
    walls: [
      [[0.6, 0.8], [0.6, 2.9], [2.5, 3.9]],
      [[6, 7.8], [6, 9], [6.2, 9.8]],
      [[8.6, 4.5], [8.6, 9], [8.3, 9.8]],
    ],
    cup: cup(6.6),
    pins: [
      { tip: [2.8, 4], handle: [2.8, 0.6] },
      { tip: [6, 7.4], handle: [0.5, 4.7] },
      { tip: [8.4, 10.1], handle: [4.8, 10.1] },
    ],
    piles: [
      { left: 0.75, right: 2.65, floor: 2.8, count: 15 },
      { left: 6.15, right: 8.45, floor: 8.9, count: 10, grey: true },
    ],
  },
  {
    name: 'All together',
    target: 31,
    walls: [
      [[0.9, 0.9], [0.9, 3.1]],
      [[4, 5.5], [4.7, 6], [4.7, 8.4], [5.5, 9.2]],
      [[5.6, 0.9], [5.6, 4.1]],
      [[8.5, 0.9], [8.5, 2.9], [7.3, 4.1]],
      [[8.4, 5.4], [8.4, 8.4], [7.3, 9.2]],
    ],
    cup: cup(6.4),
    pins: [
      { tip: [3.9, 5.15], handle: [0.45, 3.3] },
      { tip: [3.6, 4.6], handle: [3.6, 0.7] },
      { tip: [5.6, 4.4], handle: [8.4, 4.4] },
      { tip: [5.4, 9.5], handle: [8.4, 9.5] },
    ],
    piles: [
      { left: 1.05, right: 3.45, floor: 3.3, count: 15 },
      { left: 5.75, right: 8.35, floor: 2.8, count: 12, grey: true },
      { left: 4.85, right: 8.25, floor: 8.3, count: 10, grey: true },
    ],
  },
];
