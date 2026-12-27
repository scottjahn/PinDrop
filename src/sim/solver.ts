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

/**
 * Tries every pull order from where a round stands now, letting the balls settle before each
 * pull. It works from saved states, so orders that start the same way share that part of the
 * work. The round itself is not changed.
 */
export function solve(round: Round, maxEndings = MAX_ENDINGS): Solution {
  const endings: Ending[] = [];
  let complete = true;

  /** Takes over `state`, and frees it. */
  function explore(state: Round, pulled: readonly number[], pullTicks: readonly number[]): void {
    while (state.outcome === 'playing' && !state.settled) state.step();
    const { choices } = state;
    if (state.outcome !== 'playing' || choices.length === 0) {
      endings.push({ pulled, pullTicks, outcome: state.outcome, inCups: state.inCups, ticks: state.sim.tick });
    } else {
      for (const pin of choices) {
        if (endings.length >= maxEndings) {
          complete = false;
          break;
        }
        const next = state.fork();
        next.pull(pin);
        next.step();
        explore(next, [...pulled, pin], [...pullTicks, state.sim.tick]);
      }
    }
    state.sim.free();
  }

  explore(round.fork(), [], []);
  const wins = endings.filter(({ outcome }) => outcome === 'won');
  const shortest = wins.reduce<Ending | undefined>(
    (best, win) => (best && best.pulled.length <= win.pulled.length ? best : win),
    undefined,
  );
  return { endings, wins, shortest, complete };
}
