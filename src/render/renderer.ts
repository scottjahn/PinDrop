import type { Point } from '../sim/level.ts';
import type { Simulation } from '../sim/simulation.ts';
import type { Burst } from './particles.ts';
import type { Viewport } from './viewport.ts';

export interface Highlight {
  /** The pin under the player's finger or mouse, or -1. */
  readonly pin: number;
  /** A ball to point out, or -1. */
  readonly ball: number;
  /** A pin that would not move, and the one in its way. */
  readonly stuck?: { readonly pin: number; readonly blocker: number; /** How far it is off its place. */ readonly offset: number };
  /** The pin chosen with the keyboard, or -1. */
  readonly chosen?: number;
  /** The pin to suggest, or -1. */
  readonly hint?: number;
  /** Goes from 0 to 1 and back, for the mark on the suggested pin. */
  readonly pulse?: number;
  /** Leaves out movement that is only for looks. */
  readonly lessMotion?: boolean;
}

/** Everything the game needs from whatever does the drawing. */
export interface Renderer {
  readonly view: Viewport;
  resize(width: number, height: number): void;
  /** `blend` is how far to draw between the last two ticks, from 0 to 1. */
  draw(sim: Simulation, blend: number, highlight: Highlight): void;
  /** Sends bits flying from a spot on the board. */
  burst(kind: Burst, at: Point): void;
}
