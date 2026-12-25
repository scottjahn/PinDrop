import type { Level } from '../sim/level.ts';
import file from './levels.json' with { type: 'json' };

/** Every level, in playing order. The tests check the file, so the game trusts it. */
export const LEVELS = file.levels as unknown as readonly Level[];
