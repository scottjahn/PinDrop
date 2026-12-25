export type Point = readonly [x: number, y: number];

export interface PinSpec {
  /** The free end, which holds the balls. */
  readonly tip: Point;
  /** The end with the ring. The pin slides out in this direction. */
  readonly handle: Point;
}

/** Balls stacked in rows from a floor upwards, between two sides. */
export interface Pile {
  readonly left: number;
  readonly right: number;
  readonly floor: number;
  readonly count: number;
  /** Grey balls count for nothing until a coloured ball touches them. */
  readonly grey?: boolean;
}

/** Everything the physics needs to know about a level, in board units (see board.ts). */
export interface Layout {
  /** Each wall is a line through its points. */
  readonly walls: readonly (readonly Point[])[];
  /** The cup's outline, from one side of its rim to the other. */
  readonly cup: readonly Point[];
  readonly pins: readonly PinSpec[];
  readonly piles: readonly Pile[];
}

export interface Level extends Layout {
  /** Never changes once players have the level, because saved progress refers to it. */
  readonly id: string;
  readonly name: string;
  /** One short line shown above the board. */
  readonly hint?: string;
  /** Coloured balls needed in the cup. */
  readonly target: number;
  /** Set for levels that teach the controls, where every order is meant to win. */
  readonly cannotLose?: boolean;
}

/** Half the thickness of walls, cup and pins. */
export const WALL_RADIUS = 0.15;
export const CUP_RADIUS = 0.125;
export const PIN_RADIUS = 0.15;

/** Where each ball of a pile starts. */
export function layOutPile({ left, right, floor, count }: Pile, ballRadius: number): Point[] {
  const gap = ballRadius * 2.04;
  if (right - left < gap * 2) throw new Error('A pile must be at least two balls wide');
  const balls: Point[] = [];
  for (let row = 0; balls.length < count; row++) {
    const y = floor - ballRadius * 1.02 - row * gap;
    // Alternate rows start further in, so balls rest between the ones below.
    for (let x = left + gap * (row % 2 === 0 ? 0.55 : 1); x + ballRadius < right; x += gap) {
      if (balls.length < count) balls.push([x, y]);
    }
  }
  return balls;
}
