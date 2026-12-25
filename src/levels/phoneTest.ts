import type { Simulation } from '../sim/simulation.ts';

export interface Pull {
  readonly tick: number;
  readonly pin: number;
}

/**
 * A fixed ten seconds of play on the test board with the default tuning. Every device must end
 * with the same fingerprint. When the board, the tuning or the physics engine changes on
 * purpose, `npm test` fails and prints the new fingerprint to put here.
 */
export const PHONE_TEST = {
  ballCount: 200,
  pulls: [
    { tick: 60, pin: 2 },
    { tick: 200, pin: 1 },
    { tick: 340, pin: 0 },
  ],
  ticks: 600,
  fingerprint: 'eb954ef9',
} as const;

/** Makes the pulls that are due now. Call it before every step. */
export function pullOnTime(sim: Simulation, pulls: readonly Pull[]): void {
  for (const { tick, pin } of pulls) {
    if (tick === sim.tick) sim.pull(pin);
  }
}
