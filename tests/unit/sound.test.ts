import { beforeAll, describe, expect, it } from 'vitest';
import { PHONE_TEST, pullOnTime } from '../../src/levels/phoneTest.ts';
import { LEVELS } from '../../src/levels/levels.ts';
import { makeTestBoard } from '../../src/levels/testBoard.ts';
import { Round } from '../../src/sim/round.ts';
import { loadPhysics, Simulation } from '../../src/sim/simulation.ts';
import { solve } from '../../src/sim/solver.ts';
import { DEFAULT_TUNING } from '../../src/sim/tuning.ts';
import { Clatter } from '../../src/sound/clatter.ts';
import { makeSound, SAMPLE_RATE, SOUND_NAMES, type SoundName } from '../../src/sound/samples.ts';
import type { Playing } from '../../src/sound/speaker.ts';
import { Feedback } from '../../src/ui/feedback.ts';
import { named } from '../named.ts';

beforeAll(loadPhysics);

describe('makeSound', () => {
  it.each(SOUND_NAMES)('%s is short, clean and always the same', (name) => {
    const sound = makeSound(name);
    expect(sound.length / SAMPLE_RATE).toBeLessThan(1.5);
    const peak = sound.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
    expect(peak).toBeGreaterThan(0.9);
    expect(peak).toBeLessThanOrEqual(1);
    // A sound that does not begin and end in silence clicks.
    expect(Math.abs(sound[0]!)).toBeLessThan(0.05);
    expect(Math.abs(sound.at(-1)!)).toBeLessThan(0.001);
    expect(makeSound(name)).toEqual(sound);
  });
});

describe('Clatter', () => {
  it('never turns 200 balls into a roar', () => {
    const sim = new Simulation(makeTestBoard(PHONE_TEST.ballCount, DEFAULT_TUNING.ballRadius), DEFAULT_TUNING);
    const clatter = new Clatter();
    const perTick: number[] = [];
    while (sim.tick < PHONE_TEST.ticks) {
      pullOnTime(sim, PHONE_TEST.pulls);
      sim.step();
      const knocks = clatter.listen(sim);
      for (const { strength, side } of knocks) {
        expect(strength).toBeGreaterThanOrEqual(0);
        expect(strength).toBeLessThanOrEqual(1);
        expect(Math.abs(side)).toBeLessThanOrEqual(1);
      }
      perTick.push(knocks.length);
    }
    sim.free();
    const perSecond = perTick.map((_, i) => perTick.slice(i, i + 60).reduce((sum, count) => sum + count, 0));
    expect(Math.max(...perSecond)).toBeGreaterThan(5);
    expect(Math.max(...perSecond)).toBeLessThanOrEqual(34);
  });

  it('is silent while balls lie still', () => {
    const sim = new Simulation(LEVELS[0]!, DEFAULT_TUNING);
    const clatter = new Clatter();
    const knocks = Array.from({ length: 180 }, () => {
      sim.step();
      return clatter.listen(sim).length;
    });
    sim.free();
    expect(knocks.slice(60).every((count) => count === 0)).toBe(true);
  });
});

/** Plays the shortest way to win a level, and notes what would be heard and felt. */
function listenTo(id: string) {
  const heard: ({ name: SoundName } & Playing)[] = [];
  const felt: (number | number[])[] = [];
  const feedback = new Feedback({ play: (name, how) => void heard.push({ name, ...how }) }, (pattern) => void felt.push(pattern));
  const round = new Round(named(id).level, DEFAULT_TUNING);
  const { pulled, pullTicks } = solve(round.fork()).shortest!;
  feedback.start(round.sim);
  while (round.outcome === 'playing') {
    const turn = pullTicks.indexOf(round.sim.tick);
    if (turn !== -1) feedback.pulled(round.pull(pulled[turn]!));
    round.step();
    feedback.hear(round.sim);
    feedback.hearCups(round);
  }
  feedback.ended(round.outcome === 'won');
  round.sim.free();
  return { heard, felt, names: heard.map(({ name }) => name) };
}

describe('Feedback', () => {
  it('climbs a scale while the cup fills, and ends with a tune', () => {
    const { heard, felt, names } = listenTo('first-drop');
    expect(names.filter((name) => name === 'pull')).toHaveLength(1);
    expect(names).toContain('knock');
    const notes = heard.filter(({ name }) => name === 'land').map(({ pitch }) => pitch!);
    expect(notes.length).toBeGreaterThan(5);
    expect(notes).toEqual(notes.toSorted((a, b) => a - b));
    expect(names.filter((name) => name === 'full')).toHaveLength(1);
    expect(names.at(-1)).toBe('won');
    expect(felt[0]).toBe(12);
  });

  it.each([
    ['colour', 'a-touch-of-colour'],
    ['warp', 'over-there'],
    ['bump', 'pinball'],
  ] as const)('lets %s be heard, but not all the time', (sound, id) => {
    const { names } = listenTo(id);
    const count = names.filter((name) => name === sound).length;
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(80);
  });

  it('tells a pin that is stuck from one that moves', () => {
    const names: SoundName[] = [];
    const feedback = new Feedback({ play: (name) => void names.push(name) }, () => {});
    feedback.pulled(false);
    feedback.pulled(true);
    feedback.ended(false);
    expect(names).toEqual(['stuck', 'pull', 'lost']);
  });
});
