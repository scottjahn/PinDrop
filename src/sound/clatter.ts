import { BOARD } from '../sim/board.ts';
import type { Simulation } from '../sim/simulation.ts';

export interface Knock {
  /** From 0 to 1. */
  readonly strength: number;
  /** From -1 at the left of the board to 1 at the right. */
  readonly side: number;
  readonly piece: number;
}

/** A change of speed that can just be heard, and one that is as loud as it gets, in units per tick. */
const SOFTEST = 0.035;
const HARDEST = 0.32;

/** At most this many knocks in one tick, and this many saved up. */
const PER_TICK = 3;
const MOST_SAVED = 6;
/** Knocks that can be heard per tick when balls keep pouring. */
const REFILL = 0.45;

/**
 * Listens for balls that hit something. Hundreds can do so at once, which would be a roar, so it
 * picks the hardest few, and lets them get softer the longer it goes on.
 */
export class Clatter {
  /** How each piece moved in the tick before, as x, y, x, y... */
  #moves: Float32Array | undefined;
  #saved = MOST_SAVED;

  /** The knocks to sound after the latest tick, hardest first. */
  listen({ positions, previousPositions, out }: Simulation): Knock[] {
    const before = this.#moves;
    const moves = (this.#moves = positions.map((value, i) => value - previousPositions[i]!));
    this.#saved = Math.min(MOST_SAVED, this.#saved + REFILL);
    if (!before) return [];

    const knocks: Knock[] = [];
    for (let piece = 0; piece < out.length; piece++) {
      if (out[piece]) continue;
      const x = moves[piece * 2]! - before[piece * 2]!;
      const y = moves[piece * 2 + 1]! - before[piece * 2 + 1]!;
      const change = Math.sqrt(x * x + y * y);
      if (change < SOFTEST) continue;
      knocks.push({
        strength: Math.min(1, (change - SOFTEST) / (HARDEST - SOFTEST)),
        side: (positions[piece * 2]! / BOARD.width) * 2 - 1,
        piece,
      });
    }
    const chosen = knocks.toSorted((a, b) => b.strength - a.strength).slice(0, Math.min(PER_TICK, Math.floor(this.#saved)));
    const calm = 0.4 + 0.6 * (this.#saved / MOST_SAVED);
    this.#saved -= chosen.length;
    return chosen.map((knock) => ({ ...knock, strength: knock.strength * calm }));
  }
}
