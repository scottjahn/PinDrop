import { beforeAll, describe, expect, it } from 'vitest';
import { PHONE_TEST, type Pull, pullOnTime } from '../../src/levels/phoneTest.ts';
import { makeTestBoard } from '../../src/levels/testBoard.ts';
import type { Layout } from '../../src/sim/level.ts';
import { loadPhysics, PIECE, Simulation } from '../../src/sim/simulation.ts';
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

const far = { outline: [[1, 13], [1, 15], [2, 15], [2, 13]], target: 1 } as const;
const floor: Layout['walls'] = [[[1, 4], [1, 10], [8, 10], [8, 4]]];
const nothing: Layout = { walls: [], cups: [far], pins: [], piles: [] };

/** Runs a layout and returns it. The caller frees it. */
function run(layout: Partial<Layout>, ticks: number, afterTick?: (sim: Simulation) => void): Simulation {
  const sim = new Simulation({ ...nothing, ...layout }, DEFAULT_TUNING);
  while (sim.tick < ticks) {
    sim.step();
    afterTick?.(sim);
  }
  return sim;
}

const count = (sim: Simulation, piece: number): number =>
  sim.pieces.reduce((sum, each, i) => sum + (each === piece && !sim.out[i] ? 1 : 0), 0);

describe('colour', () => {
  const greys = { left: 1.2, right: 7.8, floor: 9.8, count: 10, grey: true };

  it('spreads from ball to ball, a little at a time, only by touch', () => {
    const counts: number[] = [];
    const piles = [greys, { left: 4, right: 5.2, floor: 8, count: 1 }];
    const sim = run({ walls: floor, piles }, 300, (now) => counts.push(count(now, PIECE.mixed)));
    // Nothing changes while the coloured ball is still falling.
    expect(counts[5]).toBe(1);
    expect(counts.at(-1)).toBeGreaterThan(5);
    counts.slice(1).forEach((now, i) => expect(now - counts[i]!).toBeLessThanOrEqual(4));
    sim.free();
  });

  it('is the colour of the ball that touched, and coloured balls keep their own', () => {
    const piles = [
      { left: 2, right: 7, floor: 9.8, count: 8, colour: 'blue' as const },
      { left: 2.5, right: 6.5, floor: 8, count: 6, grey: true },
      { left: 2.5, right: 6.5, floor: 4, count: 5, colour: 'red' as const },
    ];
    const sim = run({ walls: floor, piles }, 400);
    expect(count(sim, PIECE.grey)).toBe(0);
    expect(count(sim, PIECE.blue)).toBeGreaterThanOrEqual(8);
    expect(count(sim, PIECE.red)).toBeGreaterThanOrEqual(5);
    expect(count(sim, PIECE.blue) + count(sim, PIECE.red)).toBe(19);
    sim.free();
  });
});

describe('leaving the board', () => {
  it('takes a ball out of play', () => {
    const sim = run({ piles: [{ left: 5, right: 7, floor: 3, count: 3 }] }, 120);
    expect([...sim.out]).toEqual([1, 1, 1]);
    expect(sim.largestMove()).toBe(0);
    sim.free();
  });
});

describe('lava', () => {
  it('burns balls that reach it, and not ones that rest above it', () => {
    const lava = [[[1.5, 9], [4, 9]]] as const;
    const shelf = [...floor, [[5, 8], [7.5, 8]]] as const;
    const piles = [{ left: 2, right: 3.6, floor: 6, count: 6 }, { left: 5.4, right: 7, floor: 7.8, count: 3 }];
    const sim = run({ walls: shelf, lava, piles }, 200);
    expect([...sim.out]).toEqual([1, 1, 1, 1, 1, 1, 0, 0, 0]);
    expect(sim.effects.filter(({ kind }) => kind === 'burn')).toHaveLength(6);
    sim.free();
  });
});

describe('bombs', () => {
  it('lie still until a ball touches them, then take what is near', () => {
    const near = { left: 3.6, right: 5.4, floor: 4, count: 6 };
    const away = { left: 6.4, right: 7.8, floor: 9.8, count: 3 };
    const quiet = run({ walls: floor, piles: [away], bombs: [[4.5, 9.4]] }, 200);
    expect(quiet.effects).toEqual([]);
    expect(count(quiet, PIECE.bomb)).toBe(1);
    quiet.free();

    const sim = run({ walls: floor, piles: [near, away], bombs: [[4.5, 9.4]] }, 200);
    expect(sim.effects.map(({ kind }) => kind)).toEqual(['blast']);
    expect(count(sim, PIECE.bomb)).toBe(0);
    expect(sim.out.slice(6, 9)).toEqual(new Uint8Array(3));
    expect(sim.out.slice(0, 6).reduce((sum, out) => sum + out, 0)).toBeGreaterThan(0);
    sim.free();
  });

  it('set each other off, but only within reach', () => {
    const piles = [{ left: 1.4, right: 2.4, floor: 7, count: 1 }];
    const sim = run({ walls: floor, piles, bombs: [[1.9, 9.4], [3.2, 9.4], [4.5, 9.4], [7, 9.4]] }, 200);
    expect(sim.effects).toHaveLength(3);
    expect(count(sim, PIECE.bomb)).toBe(1);
    sim.free();
  });

  it('go off in lava', () => {
    const sim = run({ lava: [[[3, 9], [6, 9]]], bombs: [[4.5, 5]] }, 100);
    expect(sim.effects.map(({ kind }) => kind)).toEqual(['blast']);
    sim.free();
  });
});

/** How high a ball bounces when it is dropped straight down. */
const bounceFrom = (layout: Partial<Layout>): number => {
  let landed = false;
  let highest = Infinity;
  const piles = [{ left: 4.03, right: 5, floor: 4, count: 1 }];
  run({ piles, ...layout }, 120, (sim) => {
    const y = sim.positions[1]!;
    landed ||= y > 8;
    if (landed) highest = Math.min(highest, y);
  }).free();
  return highest;
};

describe('bumpers', () => {
  it('send a ball back higher than a floor does', () => {
    const [x] = [4.03 + 0.22 * 2.04 * 0.55];
    const offFloor = bounceFrom({ walls: [[[2, 9], [7, 9]]] });
    const offBumper = bounceFrom({ bumpers: [[x, 9]] });
    expect(offFloor).toBeGreaterThan(7.5);
    expect(offBumper).toBeLessThan(5);
  });

  it('light up when they are hit', () => {
    const sim = run({ bumpers: [[4.5, 9]], piles: [{ left: 4, right: 5, floor: 4, count: 1 }] }, 100);
    expect(sim.effects.map(({ kind }) => kind)).toContain('bump');
    sim.free();
  });
});

describe('platforms', () => {
  const pins = [
    { tip: [1, 1], handle: [2, 1] },
    { tip: [7, 1], handle: [8, 1] },
  ] as const;
  const platforms = [{ ends: [[2, 8], [4, 8]], shift: [3, 0] }] as const;

  it('move to their other place and back, one move for each pull', () => {
    const sim = run({ pins, platforms }, 30);
    expect(sim.shift).toBe(0);
    sim.pull(0);
    for (let i = 0; i < 30; i++) sim.step();
    expect(sim.shift).toBe(1);
    sim.pull(1);
    for (let i = 0; i < 30; i++) sim.step();
    expect(sim.shift).toBe(0);
    sim.free();
  });

  it('do not move for a pin that is blocked', () => {
    const wall = { tip: [3.5, 0.5], handle: [3.5, 2] } as const;
    const sim = run({ pins: [{ tip: [1, 1], handle: [2.4, 1] }, wall], platforms }, 1);
    expect(sim.pull(0)).toBe(false);
    for (let i = 0; i < 30; i++) sim.step();
    expect(sim.shift).toBe(0);
    sim.free();
  });

  it('stop what falls on them, only where they are', () => {
    const pile = [{ left: 2.4, right: 3.6, floor: 5, count: 2 }];
    const under = run({ pins, platforms, piles: pile }, 90);
    expect([...under.out]).toEqual([0, 0]);
    under.free();
    const away = new Simulation({ ...nothing, pins, platforms, piles: pile }, DEFAULT_TUNING);
    away.pull(0);
    for (let i = 0; i < 90; i++) away.step();
    expect([...away.out]).toEqual([1, 1]);
    away.free();
  });
});

describe('portals', () => {
  const portals = [[[2, 8], [7, 4]]] as const;
  const piles = [{ left: 1.8, right: 2.8, floor: 5, count: 1 }];

  it('bring a ball out of the other end at the same speed, and only once', () => {
    let largest = 0;
    let speedBefore = 0;
    let speedAfter = 0;
    const sim = run({ portals, piles }, 60, (now) => {
      const speed = now.largestMove();
      if (now.effects.length === 0) speedBefore = speed;
      else if (speedAfter === 0) speedAfter = speed;
      largest = Math.max(largest, speed);
    });
    expect(sim.effects.map(({ kind }) => kind)).toEqual(['warp']);
    expect(sim.positions[0]).toBeCloseTo(7, 0);
    expect(speedAfter - speedBefore).toBeCloseTo(26 / 3600, 3);
    // It never looks as if the ball flew across the board.
    expect(largest).toBeLessThan(0.5);
    sim.free();
  });

  it('work in both directions', () => {
    const sim = run({ portals, piles: [{ left: 6.8, right: 7.8, floor: 2, count: 1 }] }, 40);
    expect(sim.positions[0]).toBeCloseTo(2, 0);
    expect(sim.positions[1]).toBeGreaterThan(8);
    sim.free();
  });

  it('are copied with the balls that are inside them', () => {
    const sim = run({ portals, piles }, 28);
    while (sim.effects.length === 0) sim.step();
    const copy = sim.fork();
    for (let i = 0; i < 40; i++) {
      sim.step();
      copy.step();
    }
    expect(copy.fingerprint()).toBe(sim.fingerprint());
    expect(copy.effects).toHaveLength(1);
    copy.free();
    sim.free();
  });
});

describe('blocked pins', () => {
  const across = { tip: [2, 5], handle: [5, 5] } as const;
  const inFront = { tip: [6.5, 7], handle: [6.5, 3] } as const;
  const behind = { tip: [1, 7], handle: [1, 3] } as const;
  const beside = { tip: [6, 8], handle: [8, 8] } as const;

  it('cannot move until the pin in front is out', () => {
    const sim = run({ pins: [across, inFront] }, 1);
    expect(sim.blockerOf(0)).toBe(1);
    expect(sim.pull(0)).toBe(false);
    expect(sim.pins[0]!.pulled).toBe(false);
    expect(sim.pull(1)).toBe(true);
    expect(sim.pull(0)).toBe(true);
    sim.free();
  });

  it('are only blocked from the side they slide to', () => {
    const sim = run({ pins: [across, behind, beside] }, 1);
    expect([0, 1, 2].map((pin) => sim.blockerOf(pin))).toEqual([-1, -1, -1]);
    sim.free();
  });
});
