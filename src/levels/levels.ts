import type { Level } from '../sim/level.ts';
import file from './levels.json' with { type: 'json' };

/** Every level, in playing order. The tests check the file, so the game trusts it. */
export const LEVELS = file.levels as unknown as readonly Level[];

export const GROUP_SIZE = 10;
/** What each ten levels in a row are about. */
export const GROUPS = [
  'First pulls',
  'Bombs and lava',
  'Locks and colours',
  'Bumpers and platforms',
  'Portals',
  'All at once',
  'Lifts and pushers',
  'Contraptions',
] as const;
