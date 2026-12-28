export type Point = readonly [x: number, y: number];

/** The colours a cup can ask for. */
export type Colour = 'red' | 'blue';

export interface Cup {
  /** From one side of the rim to the other. */
  readonly outline: readonly Point[];
  /** Balls needed in it. */
  readonly target: number;
  /** Takes only this colour. Without one, it takes any ball that is not grey. */
  readonly colour?: Colour;
}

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
  /** Grey balls count for nothing until a coloured ball touches them, and then take its colour. */
  readonly grey?: boolean;
  /** For levels where the cups ask for colours. Without one, the colours are only for looks. */
  readonly colour?: Colour;
}

/** A short floor with two places to be. It moves to the other one each time a pin is pulled. */
export interface Platform {
  readonly ends: readonly [Point, Point];
  /** How far away its other place is, across and down. */
  readonly shift: Point;
}

/** Everything the physics needs to know about a level, in board units (see board.ts). */
export interface Layout {
  /** Each wall is a line through its points. */
  readonly walls: readonly (readonly Point[])[];
  /** Lines like walls, which burn up any ball that touches them. */
  readonly lava?: readonly (readonly Point[])[];
  readonly cups: readonly Cup[];
  readonly pins: readonly PinSpec[];
  readonly piles: readonly Pile[];
  /** A bomb goes off when a ball or lava touches it, and takes everything near it along. */
  readonly bombs?: readonly Point[];
  /** Round posts that knock balls away. */
  readonly bumpers?: readonly Point[];
  readonly platforms?: readonly Platform[];
  /** Pairs of rings. Whatever goes into one comes out of the other, still moving as it was. */
  readonly portals?: readonly (readonly [Point, Point])[];
}

export interface Level extends Layout {
  /** Never changes once players have the level, because saved progress refers to it. */
  readonly id: string;
  readonly name: string;
  /** One short line shown above the board. */
  readonly hint?: string;
  /** Set for levels that teach the controls, where every order is meant to win. */
  readonly cannotLose?: boolean;
}

/** Half the thickness of walls, lava, cups, pins and platforms. */
export const WALL_RADIUS = 0.15;
export const LAVA_RADIUS = 0.2;
export const CUP_RADIUS = 0.125;
export const PIN_RADIUS = 0.15;
export const PLATFORM_RADIUS = 0.15;
/** From the middle of a pin's ring to its outer edge. */
export const RING_RADIUS = 0.5;
export const BUMPER_RADIUS = 0.42;
export const PORTAL_RADIUS = 0.5;
export const BOMB_RADIUS = 0.38;
/** Everything with its middle this close to a bomb is destroyed with it. */
export const BLAST_RADIUS = 1.5;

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
