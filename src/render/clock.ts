import { TICKS_PER_SECOND } from '../sim/simulation.ts';

/** After a hiccup, run at most this many ticks and let the rest go, or a slow phone never catches up. */
const MAX_TICKS = 4;

/** Turns uneven frame times into whole simulation ticks. */
export class FixedClock {
  #owed = 0;

  /** Returns how many ticks to run now. */
  advance(elapsedMs: number): number {
    this.#owed += (elapsedMs * TICKS_PER_SECOND) / 1000;
    const ticks = Math.floor(this.#owed);
    this.#owed -= ticks;
    return Math.min(ticks, MAX_TICKS);
  }

  /** How far the present moment is between the last two ticks, from 0 to 1. */
  get blend(): number {
    return this.#owed;
  }
}
