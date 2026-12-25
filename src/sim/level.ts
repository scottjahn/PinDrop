export type Point = readonly [x: number, y: number];

export interface PinSpec {
  /** The free end, which holds the balls. */
  readonly tip: Point;
  /** The end with the ring. The pin slides out in this direction. */
  readonly handle: Point;
}

/** Everything that differs between levels, in board units (see board.ts). */
export interface Level {
  /** Each wall is a line through its points. */
  readonly walls: readonly (readonly Point[])[];
  readonly cup: readonly Point[];
  readonly pins: readonly PinSpec[];
  readonly balls: readonly Point[];
}

/** Half the thickness of walls, cup and pins. */
export const WALL_RADIUS = 0.15;
export const CUP_RADIUS = 0.125;
export const PIN_RADIUS = 0.15;
