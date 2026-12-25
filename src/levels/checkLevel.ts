import { BOARD } from '../sim/board.ts';
import { CUP_RADIUS, type Level, layOutPile, PIN_RADIUS, type Point, WALL_RADIUS } from '../sim/level.ts';
import { Round } from '../sim/round.ts';
import { type Solution, solve } from '../sim/solver.ts';
import { DEFAULT_TUNING } from '../sim/tuning.ts';

/** A win must land this many balls more than the target, so that it never hangs on one ball. */
const SPARE_BALLS = 2;
/** Keeps a pin's whole ring on the board. */
const RING_MARGIN = 0.4;

/** What is wrong with where things are placed. An empty list means nothing. */
export function findLayoutProblems(level: Level): string[] {
  const problems: string[] = [];
  level.pins.forEach(({ tip, handle }, i) => {
    const onBoard = [tip, handle].every(
      ([x, y]) =>
        x >= RING_MARGIN && x <= BOARD.width - RING_MARGIN && y >= RING_MARGIN && y <= BOARD.height - RING_MARGIN,
    );
    if (!onBoard) problems.push(`Pin ${i + 1} sticks out of the board`);
    if (gapToLine(tip, handle, handle) < 1) problems.push(`Pin ${i + 1} is too short`);
  });

  const { ballRadius } = DEFAULT_TUNING;
  const solids = [
    ...level.walls.map((points, i) => ({ name: `wall ${i + 1}`, points, radius: WALL_RADIUS })),
    { name: 'the cup', points: level.cup, radius: CUP_RADIUS },
    ...level.pins.map(({ tip, handle }, i) => ({ name: `pin ${i + 1}`, points: [tip, handle], radius: PIN_RADIUS })),
  ];
  const piles = level.piles.map((pile, i) => {
    try {
      return layOutPile(pile, ballRadius);
    } catch {
      problems.push(`Pile ${i + 1} is too narrow`);
      return [];
    }
  });

  piles.forEach((balls, i) => {
    for (const { name, points, radius } of solids) {
      const overlaps = balls.some((ball) =>
        points.slice(1).some((to, n) => gapToLine(ball, points[n]!, to) < ballRadius + radius - 0.001),
      );
      if (overlaps) problems.push(`Pile ${i + 1} overlaps ${name}`);
    }
    piles.slice(i + 1).forEach((others, n) => {
      const overlaps = balls.some((ball) => others.some((other) => gapToLine(ball, other, other) < ballRadius * 2 - 0.001));
      if (overlaps) problems.push(`Pile ${i + 1} overlaps pile ${i + n + 2}`);
    });
  });
  return problems;
}

/** What is wrong with how a level plays, given everything that can happen in it. */
export function findPlayProblems(level: Level, { endings, wins, complete }: Solution): string[] {
  if (!complete) return ['There are too many pull orders to check. Use fewer pins'];
  if (wins.length === 0) return ['It cannot be won'];
  const problems: string[] = [];
  const fewest = Math.min(...wins.map(({ inCup }) => inCup));
  if (fewest < level.target + SPARE_BALLS) {
    problems.push(`A win can land only ${fewest} balls. Set the target to ${fewest - SPARE_BALLS} or less`);
  }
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

function gapToLine([x, y]: Point, [x1, y1]: Point, [x2, y2]: Point): number {
  const [dx, dy] = [x2 - x1, y2 - y1];
  const length = dx * dx + dy * dy;
  const along = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / length));
  return Math.hypot(x - x1 - dx * along, y - y1 - dy * along);
}
