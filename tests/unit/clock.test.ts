import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../src/render/clock.ts';

describe('FixedClock', () => {
  it.each([60, 90, 120, 144, 47])('runs 60 ticks a second on a %i Hz screen', (hertz) => {
    const clock = new FixedClock();
    let ticks = 0;
    for (let frame = 0; frame < hertz * 10; frame++) {
      ticks += clock.advance(1000 / hertz);
      expect(clock.blend).toBeGreaterThanOrEqual(0);
      expect(clock.blend).toBeLessThan(1);
    }
    expect(Math.abs(ticks - 600)).toBeLessThanOrEqual(1);
  });

  it('does not try to catch up after a long pause', () => {
    const clock = new FixedClock();
    expect(clock.advance(60_000)).toBeLessThanOrEqual(4);
    expect(clock.advance(0)).toBe(0);
  });
});
