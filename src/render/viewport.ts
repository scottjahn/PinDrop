import { BOARD } from '../sim/board.ts';
import type { Point } from '../sim/level.ts';

/** Where the board sits on the canvas, in canvas pixels. */
export interface Viewport {
  /** Canvas pixels per board unit. */
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/** Fits the whole board in the canvas, as large as possible and centred. */
export function fitBoard(canvasWidth: number, canvasHeight: number): Viewport {
  const scale = Math.min(canvasWidth / BOARD.width, canvasHeight / BOARD.height);
  return {
    scale,
    x: (canvasWidth - BOARD.width * scale) / 2,
    y: (canvasHeight - BOARD.height * scale) / 2,
  };
}

/** The spot on the board under a canvas pixel. */
export function toBoard(view: Viewport, canvasX: number, canvasY: number): Point {
  return [(canvasX - view.x) / view.scale, (canvasY - view.y) / view.scale];
}
