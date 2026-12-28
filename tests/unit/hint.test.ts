import { beforeAll, describe, expect, it } from 'vitest';
import { LEVELS } from '../../src/levels/levels.ts';
import { Round } from '../../src/sim/round.ts';
import { loadPhysics } from '../../src/sim/simulation.ts';
import { DEFAULT_TUNING } from '../../src/sim/tuning.ts';
import { findHint } from '../../src/ui/hint.ts';
import { named } from '../named.ts';

beforeAll(loadPhysics);

function settle(round: Round): void {
  do round.step();
  while (round.outcome === 'playing' && !round.settled);
}

describe('findHint', () => {
  // Follows nothing but hints, from the start of every level.
  it.each(LEVELS.map((level, i) => [i + 1, level] as const))('leads to a win in level %i', async (_, level) => {
    const round = new Round(level, DEFAULT_TUNING);
    settle(round);
    while (round.outcome === 'playing') {
      const hint = await findHint(round, new AbortController().signal);
      expect(hint).toBeTypeOf('number');
      expect(round.pull(hint as number)).toBe(true);
      settle(round);
    }
    expect(round.outcome).toBe('won');
    round.sim.free();
  });

  it('says so when a level can no longer be won', async () => {
    // In "After you", greys first loses, but the round goes on until one gets into the cup.
    const round = new Round(named('after-you').level, DEFAULT_TUNING);
    settle(round);
    expect(round.pull(1)).toBe(true);
    expect(await findHint(round, new AbortController().signal)).toBe('hopeless');
    round.sim.free();
  });

  it('leaves the round alone, and stops when told to', async () => {
    const round = new Round(LEVELS[9]!, DEFAULT_TUNING);
    const before = [round.sim.tick, round.sim.fingerprint()];
    const search = new AbortController();
    const hint = findHint(round, search.signal);
    search.abort();
    expect(await hint).toBe('stopped');
    expect([round.sim.tick, round.sim.fingerprint()]).toEqual(before);
    round.sim.free();
  });
});
