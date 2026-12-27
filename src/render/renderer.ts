import type { Simulation } from '../sim/simulation.ts';
import type { Viewport } from './viewport.ts';

export interface Highlight {
  /** The pin under the player's finger, or -1. */
  readonly pin: number;
  /** A ball to point out, or -1. */
  readonly ball: number;
  /** A pin that would not move, and the one in its way. */
  readonly stuck?: { readonly pin: number; readonly blocker: number; /** How far it is off its place. */ readonly offset: number };
}

/** Everything the game needs from whatever does the drawing. */
export interface Renderer {
  readonly view: Viewport;
  resize(width: number, height: number): void;
  /** `blend` is how far to draw between the last two ticks, from 0 to 1. */
  draw(sim: Simulation, blend: number, highlight: Highlight): void;
}
