import type { Outcome, Round } from './round.ts';

/** How one way of playing a level ends. */
export interface Ending {
  /** The pins that were pulled, in order, up to the end of the round. */
  readonly pulled: readonly number[];
  /** The tick of each of those pulls. */
  readonly pullTicks: readonly number[];
  readonly outcome: Outcome;
  /** For each cup, the balls that counted. */
  readonly inCups: readonly number[];
  readonly ticks: number;
}

export interface Solution {
  readonly endings: readonly Ending[];
  readonly wins: readonly Ending[];
  /** The win with the fewest pulls. */
  readonly shortest: Ending | undefined;
  /** False if the search was cut off, so there may be endings that are not listed. */
  readonly complete: boolean;
}

/** Enough to try every order of six pins. */
const MAX_ENDINGS = 1000;

/** Ticks to run before letting the caller do something else. */
const TICKS_PER_SLICE = 20;

/**
 * Plays a round on in every possible way, letting the balls settle before each pull. It works from
 * saved states, so orders that start the same way share that part of the work. It takes over the
 * round, and frees it. Gives each ending as it finds it, and nothing now and then in between, so
 * that a caller can spread the work out or stop early.
 */
export function* playOut(
  round: Round,
  pulled: readonly number[] = [],
  pullTicks: readonly number[] = [],
): Generator<Ending | undefined, void> {
  try {
    while (round.outcome === 'playing' && !round.settled) {
      round.step();
      if (round.sim.tick % TICKS_PER_SLICE === 0) yield undefined;
    }
    const { choices } = round;
    if (round.outcome !== 'playing' || choices.length === 0) {
      yield { pulled, pullTicks, outcome: round.outcome, inCups: round.inCups, ticks: round.sim.tick };
      return;
    }
    for (const pin of choices) {
      const next = round.fork();
      next.pull(pin);
      next.step();
      yield* playOut(next, [...pulled, pin], [...pullTicks, round.sim.tick]);
    }
  } finally {
    round.sim.free();
  }
}

/** Tries every pull order from where a round stands now. The round itself is not changed. */
export function solve(round: Round, maxEndings = MAX_ENDINGS): Solution {
  const endings: Ending[] = [];
  let complete = true;
  for (const ending of playOut(round.fork())) {
    if (endings.length >= maxEndings) {
      complete = false;
      break;
    }
    if (ending) endings.push(ending);
  }
  const wins = endings.filter(({ outcome }) => outcome === 'won');
  const shortest = wins.reduce<Ending | undefined>(
    (best, win) => (best && best.pulled.length <= win.pulled.length ? best : win),
    undefined,
  );
  return { endings, wins, shortest, complete };
}
