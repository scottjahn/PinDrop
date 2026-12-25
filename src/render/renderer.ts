import type { Simulation } from '../sim/simulation.ts';
import type { Viewport } from './viewport.ts';

/** Everything the game needs from whatever does the drawing. */
export interface Renderer {
  readonly view: Viewport;
  resize(width: number, height: number): void;
  /**
   * `blend` is how far to draw between the last two ticks, from 0 to 1. `pressedPin` is the pin
   * under the player's finger, or -1.
   */
  draw(sim: Simulation, blend: number, pressedPin: number): void;
}
