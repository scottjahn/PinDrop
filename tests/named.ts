import { LEVELS } from '../src/levels/levels.ts';
import type { Level } from '../src/sim/level.ts';

/** A level by its id, which stays the same when levels are added or change places. */
export function named(id: string): { readonly level: Level; readonly number: number } {
  const index = LEVELS.findIndex((level) => level.id === id);
  if (index === -1) throw new Error(`There is no level "${id}"`);
  return { level: LEVELS[index]!, number: index + 1 };
}
