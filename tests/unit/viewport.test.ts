import { describe, expect, it } from 'vitest';
import { fitBoard, toBoard } from '../../src/render/viewport.ts';
import { BOARD } from '../../src/sim/board.ts';

describe('fitBoard', () => {
  it.each([
    ['tall phone', 1081, 2100],
    ['wide desktop', 1920, 900],
    ['same shape as the board', 900, 1600],
    ['tiny window', 90, 40],
  ])('keeps the whole board visible, centred and as large as possible: %s', (_name, width, height) => {
    const { scale, x, y } = fitBoard(width, height);
    const right = x + BOARD.width * scale;
    const bottom = y + BOARD.height * scale;

    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(width - right).toBeCloseTo(x);
    expect(height - bottom).toBeCloseTo(y);
    expect(Math.min(x, y)).toBeCloseTo(0);
  });
});

describe('toBoard', () => {
  it('finds the spot on the board under a canvas pixel', () => {
    const view = fitBoard(1000, 1600);
    expect(toBoard(view, 50, 0)).toEqual([0, 0]);
    expect(toBoard(view, 950, 1600)).toEqual([BOARD.width, BOARD.height]);
  });
});
