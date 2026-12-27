import { beforeAll, describe, expect, it } from 'vitest';
import { LEVELS } from '../../src/levels/levels.ts';
import { Round } from '../../src/sim/round.ts';
import { loadPhysics } from '../../src/sim/simulation.ts';
import { solve } from '../../src/sim/solver.ts';
import { DEFAULT_TUNING } from '../../src/sim/tuning.ts';

beforeAll(loadPhysics);

const start = (level: number): Round => new Round(LEVELS[level - 1]!, DEFAULT_TUNING);

function run(round: Round, ticks: number): void {
  for (let i = 0; i < ticks; i++) round.step();
}

describe('a copy of a round', () => {
  it('carries on exactly like the original, even from the middle of a fall', () => {
    const original = start(10);
    run(original, 60);
    original.pull(1);
    run(original, 25);

    const copy = original.fork();
    for (const round of [original, copy]) {
      run(round, 80);
      round.pull(2);
      run(round, 200);
    }
    expect(copy.sim.fingerprint()).toBe(original.sim.fingerprint());
    expect([...copy.sim.pieces]).toEqual([...original.sim.pieces]);
    expect([...copy.sim.out]).toEqual([...original.sim.out]);
    expect(copy.sim.tick).toBe(original.sim.tick);
    original.sim.free();
    copy.sim.free();
  });

  it('does not affect the original', () => {
    const original = start(3);
    run(original, 60);
    const before = original.sim.fingerprint();
    const copy = original.fork();
    copy.pull(0);
    run(copy, 60);
    expect(original.sim.fingerprint()).toBe(before);
    expect(original.sim.pins[0]!.pulled).toBe(false);
    original.sim.free();
    copy.sim.free();
  });
});

describe('solve', () => {
  it('finds wins that really win when played from the start', () => {
    const round = start(10);
    const { wins, endings, complete } = solve(round);
    round.sim.free();
    expect(complete).toBe(true);
    expect(wins.length).toBeGreaterThan(1);
    expect(endings.length).toBeGreaterThan(wins.length);

    for (const { pulled, inCups, ticks } of wins) {
      const replay = start(10);
      const left = [...pulled];
      while (replay.outcome === 'playing') {
        if (replay.settled && left.length > 0) replay.pull(left.shift()!);
        replay.step();
      }
      expect(replay.outcome).toBe('won');
      expect([replay.inCups, replay.sim.tick]).toEqual([inCups, ticks]);
      replay.sim.free();
    }
  });

  it('works from the middle of a round, and sees when it is already lost', () => {
    const round = start(8);
    run(round, 60);
    round.pull(0);
    expect(solve(round).shortest?.pulled).toEqual([1, 2]);

    // Opening the bottom before the grey balls are in means they fall in grey.
    run(round, 200);
    round.pull(2);
    expect(solve(round).wins).toEqual([]);
    round.sim.free();
  });

  it('says so when it had to stop early', () => {
    const round = start(10);
    const { complete, endings } = solve(round, 3);
    expect(complete).toBe(false);
    expect(endings).toHaveLength(3);
    round.sim.free();
  });
});
