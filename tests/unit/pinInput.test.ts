import { describe, expect, it } from 'vitest';
import type { Pin } from '../../src/sim/simulation.ts';
import { pickPin } from '../../src/ui/pinInput.ts';

function pin(tip: [number, number], direction: [number, number], length: number, pulled = false): Pin {
  const handle = [tip[0] + direction[0] * length, tip[1] + direction[1] * length] as const;
  return { tip, handle, direction, length, pulled, travel: 0, previousTravel: 0 };
}

describe('pickPin', () => {
  const pins = [pin([1, 4], [1, 0], 5), pin([1, 5], [1, 0], 5), pin([8, 2], [0, 1], 6)];

  it('takes the nearest pin when touch areas overlap', () => {
    expect(pickPin(pins, [3, 4.4], 0.7)).toBe(0);
    expect(pickPin(pins, [3, 4.6], 0.7)).toBe(1);
  });

  it('reaches past both ends of a pin, but no further than asked', () => {
    expect(pickPin(pins, [0.5, 4], 0.6)).toBe(0);
    expect(pickPin(pins, [8, 8.5], 0.6)).toBe(2);
    expect(pickPin(pins, [8, 8.7], 0.6)).toBe(-1);
  });

  it('ignores pins that are already out', () => {
    expect(pickPin([pin([1, 4], [1, 0], 5, true)], [3, 4], 1)).toBe(-1);
  });
});
