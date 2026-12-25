import { beforeAll, describe, expect, it } from 'vitest';
import { PHONE_TEST, type Pull, pullOnTime } from '../../src/levels/phoneTest.ts';
import { makeTestBoard } from '../../src/levels/testBoard.ts';
import type { Layout } from '../../src/sim/level.ts';
import { loadPhysics, Simulation } from '../../src/sim/simulation.ts';
import { DEFAULT_TUNING, type Tuning } from '../../src/sim/tuning.ts';

beforeAll(loadPhysics);

function make(changes: Partial<Tuning> = {}, balls: number = PHONE_TEST.ballCount): Simulation {
  const tuning = { ...DEFAULT_TUNING, ...changes };
  return new Simulation(makeTestBoard(balls, tuning.ballRadius), tuning);
}

function play(sim: Simulation, pulls: readonly Pull[], ticks: number, afterTick?: () => void): void {
  while (sim.tick < ticks) {
    pullOnTime(sim, pulls);
    sim.step();
    afterTick?.();
  }
}

function heights(sim: Simulation): number[] {
  return Array.from(sim.positions).filter((_, i) => i % 2 === 1);
}

describe('repeatable results', () => {
  it('ends the phone test with the fingerprint every device must match', () => {
    const sim = make();
    play(sim, PHONE_TEST.pulls, PHONE_TEST.ticks);
    expect(sim.fingerprint()).toBe(PHONE_TEST.fingerprint);
    sim.free();
  });

  it('gives a different fingerprint when one pull is a single tick later', () => {
    const [first, ...rest] = PHONE_TEST.pulls;
    const sim = make();
    play(sim, [{ ...first, tick: first.tick + 1 }, ...rest], PHONE_TEST.ticks);
    expect(sim.fingerprint()).not.toBe(PHONE_TEST.fingerprint);
    sim.free();
  });
});

describe('solid walls and pins', () => {
  it.each<[string, Partial<Tuning>, number]>([
    ['default tuning', {}, 200],
    ['smallest balls, falling as hard as the sliders allow', { gravity: 60, ballRadius: 0.14, bounce: 0 }, 300],
    ['fastest pins', { pinSpeed: 60, gravity: 60 }, 200],
    ['big bouncy balls', { ballRadius: 0.28, bounce: 0.9 }, 300],
    ['sticky balls', { friction: 1 }, 200],
  ])('let nothing through: %s', (_name, changes, balls) => {
    const sim = make(changes, balls);
    expect(sim.positions).toHaveLength(balls * 2);

    // With every pin in, nothing gets below the lowest one.
    play(sim, [], 120);
    expect(Math.max(...heights(sim))).toBeLessThan(11);

    const pulls = [{ tick: 120, pin: 2 }, { tick: 220, pin: 1 }, { tick: 320, pin: 0 }];
    play(sim, pulls, 700, () => {
      for (let i = 0; i < sim.positions.length; i += 2) {
        const [x, y] = [sim.positions[i]!, sim.positions[i + 1]!];
        const inHopper = x > 1.3 && x < 7.7;
        if (y < 8.6 && !inHopper) throw new Error(`Ball ${i / 2} went through the hopper wall at tick ${sim.tick}`);
      }
    });
    expect(sim.countEscaped()).toBe(0);
    sim.free();
  });
});

describe('pulling a pin', () => {
  it('drops the balls it held and leaves the rest', () => {
    const sim = make();
    play(sim, [], 60);
    expect(sim.pull(2)).toBe(true);
    play(sim, [], 200);
    const landed = heights(sim).filter((y) => y > 11.4).length;
    const held = heights(sim).filter((y) => y < 6.2).length;
    expect(landed).toBeGreaterThan(40);
    expect(held).toBeGreaterThan(100);
    sim.free();
  });

  it('works once per pin', () => {
    const sim = make({}, 20);
    expect(sim.pull(0)).toBe(true);
    expect(sim.pull(0)).toBe(false);
    expect(sim.pull(99)).toBe(false);
    sim.free();
  });
});

describe('colour', () => {
  /** One coloured ball dropped onto a row of grey ones, all in a box. */
  const box: Layout = {
    walls: [[[1, 4], [1, 10], [8, 10], [8, 4]]],
    cup: [[3, 13], [3.4, 15], [5.6, 15], [6, 13]],
    pins: [],
    piles: [
      { left: 1.2, right: 7.8, floor: 9.8, count: 10, grey: true },
      { left: 4, right: 5.2, floor: 8, count: 1 },
    ],
  };

  it('spreads from ball to ball, one at a time, only by touch', () => {
    const sim = new Simulation(box, DEFAULT_TUNING);
    const counts: number[] = [];
    while (sim.tick < 300) {
      sim.step();
      counts.push(sim.coloured.reduce((sum, coloured) => sum + coloured, 0));
    }
    // Nothing changes while the coloured ball is still falling.
    expect(counts[5]).toBe(1);
    expect(counts.at(-1)).toBeGreaterThan(5);
    counts.slice(1).forEach((count, i) => expect(count - counts[i]!).toBeLessThanOrEqual(4));
    sim.free();
  });
});

describe('leaving the board', () => {
  it('takes a ball out of play', () => {
    const open: Layout = { walls: [], cup: [[1, 13], [1, 15], [2, 15], [2, 13]], pins: [], piles: [{ left: 5, right: 7, floor: 3, count: 3 }] };
    const sim = new Simulation(open, DEFAULT_TUNING);
    while (sim.tick < 120) sim.step();
    expect([...sim.out]).toEqual([1, 1, 1]);
    expect(sim.largestMove()).toBe(0);
    sim.free();
  });
});
