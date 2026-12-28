import { BOARD } from '../sim/board.ts';
import { distance, gapToPath } from '../sim/geometry.ts';
import {
  BOMB_RADIUS, BUMPER_RADIUS, CUP_RADIUS, LAVA_RADIUS, type Level, layOutPile, PIN_RADIUS, PLATFORM_RADIUS, type Point,
  PORTAL_RADIUS, WALL_RADIUS,
} from '../sim/level.ts';
import { Round } from '../sim/round.ts';
import { type Solution, solve } from '../sim/solver.ts';
import { DEFAULT_TUNING } from '../sim/tuning.ts';

/** A win must land this many balls more than each target, so that it never hangs on one ball. */
const SPARE_BALLS = 2;
/** Keeps a pin's ring on the board. */
const RING_MARGIN = 0.4;
/** Ignores overlaps too small to matter. */
const SLACK = 0.001;

/** What is wrong with where things are placed. An empty list means nothing. */
export function findLayoutProblems(level: Level): string[] {
  const problems: string[] = [];
  level.pins.forEach(({ tip, handle }, i) => {
    const onBoard = [tip, handle].every(
      ([x, y]) =>
        x >= RING_MARGIN && x <= BOARD.width - RING_MARGIN && y >= RING_MARGIN && y <= BOARD.height - RING_MARGIN,
    );
    if (!onBoard) problems.push(`Pin ${i + 1} sticks out of the board`);
    if (distance(tip, handle) < 1) problems.push(`Pin ${i + 1} is too short`);
  });
  level.portals?.forEach(([one, other], i) => {
    if (distance(one, other) < PORTAL_RADIUS * 3) problems.push(`The ends of portal ${i + 1} are too close together`);
  });
  problems.push(...findColourProblems(level));

  const solids = [
    ...level.walls.map((points, i) => ({ name: `wall ${i + 1}`, points, radius: WALL_RADIUS })),
    ...(level.lava ?? []).map((points, i) => ({ name: `lava ${i + 1}`, points, radius: LAVA_RADIUS })),
    ...level.cups.map(({ outline }, i) => ({ name: `cup ${i + 1}`, points: outline, radius: CUP_RADIUS })),
    ...level.pins.map(({ tip, handle }, i) => ({ name: `pin ${i + 1}`, points: [tip, handle], radius: PIN_RADIUS })),
    ...(level.bumpers ?? []).map((at, i) => ({ name: `bumper ${i + 1}`, points: [at, at], radius: BUMPER_RADIUS })),
    ...(level.platforms ?? []).map(({ ends }, i) => ({ name: `platform ${i + 1}`, points: ends, radius: PLATFORM_RADIUS })),
    ...(level.portals ?? []).flatMap((ends, i) =>
      ends.map((at) => ({ name: `portal ${i + 1}`, points: [at, at], radius: PORTAL_RADIUS })),
    ),
  ];
  const groups: { name: string; radius: number; spots: readonly Point[] }[] = [];
  level.piles.forEach((pile, i) => {
    const name = `Pile ${i + 1}`;
    try {
      groups.push({ name, radius: DEFAULT_TUNING.ballRadius, spots: layOutPile(pile, DEFAULT_TUNING.ballRadius) });
    } catch {
      problems.push(`${name} is too narrow`);
    }
  });
  level.bombs?.forEach((at, i) => groups.push({ name: `Bomb ${i + 1}`, radius: BOMB_RADIUS, spots: [at] }));

  groups.forEach(({ name, radius, spots }, i) => {
    for (const solid of solids) {
      const room = radius + solid.radius - SLACK;
      if (spots.some((spot) => gapToPath(spot, solid.points) < room)) problems.push(`${name} overlaps ${solid.name}`);
    }
    for (const other of groups.slice(i + 1)) {
      const room = radius + other.radius - SLACK;
      if (spots.some((spot) => other.spots.some((otherSpot) => distance(spot, otherSpot) < room))) {
        problems.push(`${name} overlaps ${other.name.toLowerCase()}`);
      }
    }
  });
  return problems;
}

/** Cups with colours only make sense if everything in the level has one. */
function findColourProblems({ cups, piles }: Level): string[] {
  const colours = cups.map(({ colour }) => colour);
  if (cups.length > 1 && (colours.includes(undefined) || new Set(colours).size < cups.length)) {
    return ['Each cup needs a colour of its own'];
  }
  const needsColour = colours.some((colour) => colour !== undefined);
  return piles.flatMap(({ grey, colour }, i) => {
    if (needsColour && !grey && !colour) return [`Pile ${i + 1} needs a colour, because the cups have them`];
    return [];
  });
}

/** What is wrong with how a level plays, given everything that can happen in it. */
export function findPlayProblems(level: Level, { endings, wins, complete }: Solution): string[] {
  if (!complete) return ['There are too many pull orders to check. Use fewer pins'];
  if (wins.length === 0) return ['It cannot be won'];
  const problems: string[] = [];
  level.cups.forEach(({ target }, i) => {
    const fewest = Math.min(...wins.map(({ inCups }) => inCups[i]!));
    if (fewest >= target + SPARE_BALLS) return;
    const cup = level.cups.length > 1 ? ` in cup ${i + 1}` : '';
    problems.push(`A win can land only ${fewest} balls${cup}. Set the target to ${fewest - SPARE_BALLS} or less`);
  });
  if (level.cannotLose && wins.length < endings.length) problems.push('It can be lost, but is marked as one that cannot');
  if (!level.cannotLose && wins.length === endings.length) problems.push('Every order wins, so there is no puzzle');
  return problems;
}

export interface LevelReport {
  readonly problems: readonly string[];
  /** Left out when the layout is too broken to play. */
  readonly solution?: Solution;
}

/** Checks a level completely, by playing it every possible way. */
export function checkLevel(level: Level): LevelReport {
  const layoutProblems = findLayoutProblems(level);
  if (layoutProblems.length > 0) return { problems: layoutProblems };
  const round = new Round(level, DEFAULT_TUNING);
  try {
    const solution = solve(round);
    return { problems: findPlayProblems(level, solution), solution };
  } finally {
    round.sim.free();
  }
}
