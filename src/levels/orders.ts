import type { Level } from '../sim/level.ts';
import { type OrderResult, playOrder } from '../sim/round.ts';
import { DEFAULT_TUNING } from '../sim/tuning.ts';

export interface OrderEnding extends OrderResult {
  /** The pins that were pulled, up to the end of the round. */
  readonly pulled: readonly number[];
}

/** Plays a level in every possible order. Orders that only differ after the end are listed once. */
export function playEveryOrder(level: Level): OrderEnding[] {
  const endings = new Map<string, OrderEnding>();
  for (const order of permutations(level.pins.map((_, pin) => pin))) {
    const known = [...endings.values()].some(({ pulled }) => pulled.every((pin, i) => pin === order[i]));
    if (known) continue;
    const ending = playOrder(level, DEFAULT_TUNING, order);
    const pulled = order.slice(0, ending.pullTicks.length);
    endings.set(pulled.join(), { pulled, ...ending });
  }
  return [...endings.values()];
}

function permutations(items: readonly number[]): number[][] {
  if (items.length === 0) return [[]];
  return items.flatMap((item) => permutations(items.filter((other) => other !== item)).map((rest) => [item, ...rest]));
}
