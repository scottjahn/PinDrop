import { BOARD } from '../sim/board';

/** Where the board sits on the canvas, in canvas pixels. */
export interface Viewport {
  /** Canvas pixels per board unit. */
  scale: number;
  x: number;
  y: number;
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
