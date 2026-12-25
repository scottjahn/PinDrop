import type { Level, Point } from './level.ts';
import { Simulation, TICKS_PER_SECOND } from './simulation.ts';
import type { Tuning } from './tuning.ts';

/**
 * "grey" is a loss because a grey ball got into the cup. "short" is a loss because too few
 * balls can still get there.
 */
export type Outcome = 'playing' | 'won' | 'grey' | 'short';

/** Slower than this, in board units per tick, is as good as still. */
const STILL = 0.005;
/** Balls must be still for this long. A ball at the top of a bounce is only still for a moment. */
const SETTLE_TICKS = TICKS_PER_SECOND / 2;
/** Treat the balls as settled this long after the last pull, in case one never stops. */
const PATIENCE_TICKS = TICKS_PER_SECOND * 10;

/** One attempt at a level: the simulation plus the rules for winning and losing. */
export class Round {
  readonly level: Level;
  readonly sim: Simulation;
  outcome: Outcome = 'playing';
  /** Coloured balls in the cup now. */
  inCup = 0;
  /** The grey ball that lost the round, or -1. */
  greyInCup = -1;
  #stillTicks = 0;
  #ticksSincePull = 0;

  constructor(level: Level, tuning: Readonly<Tuning>) {
    this.level = level;
    this.sim = new Simulation(level, tuning);
  }

  get settled(): boolean {
    return this.#stillTicks >= SETTLE_TICKS || this.#ticksSincePull >= PATIENCE_TICKS;
  }

  /** Returns false if the pin is already out or the round is over. */
  pull(pin: number): boolean {
    if (this.outcome !== 'playing' || !this.sim.pull(pin)) return false;
    this.#stillTicks = 0;
    this.#ticksSincePull = 0;
    return true;
  }

  step(): void {
    this.sim.step();
    this.#ticksSincePull++;
    this.#stillTicks = this.sim.largestMove() < STILL ? this.#stillTicks + 1 : 0;
    this.#lookInCup();
    if (this.outcome === 'playing') this.outcome = this.#judge();
  }

  #judge(): Outcome {
    const { sim, level } = this;
    if (this.greyInCup !== -1) return 'grey';
    if (this.settled && this.inCup >= level.target) return 'won';
    const inPlay = sim.out.reduce((count, out) => count + (out ? 0 : 1), 0);
    if (inPlay < level.target) return 'short';
    if (this.settled && sim.pins.every((pin) => pin.pulled)) return 'short';
    return 'playing';
  }

  #lookInCup(): void {
    const { positions, coloured, out } = this.sim;
    this.inCup = 0;
    for (let ball = 0; ball < out.length; ball++) {
      if (out[ball] || !isInside(this.level.cup, positions[ball * 2]!, positions[ball * 2 + 1]!)) continue;
      if (coloured[ball]) this.inCup++;
      else if (this.greyInCup === -1 && this.outcome === 'playing') this.greyInCup = ball;
    }
  }
}

/** Whether a spot is inside an outline. The last point joins back to the first: the cup's rim. */
function isInside(outline: readonly Point[], x: number, y: number): boolean {
  let inside = false;
  outline.forEach(([x1, y1], i) => {
    const [x2, y2] = outline[(i + 1) % outline.length]!;
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside;
  });
  return inside;
}

/** Longer than any round can last, as a guard against a round that never ends. */
const MAX_TICKS = TICKS_PER_SECOND * 120;

export interface OrderResult {
  readonly outcome: Outcome;
  readonly inCup: number;
  /** The tick of each pull made before the round ended. */
  readonly pullTicks: readonly number[];
  readonly ticks: number;
}

/** Plays a level without a screen, letting the balls settle before each pull. */
export function playOrder(level: Level, tuning: Readonly<Tuning>, order: readonly number[]): OrderResult {
  const round = new Round(level, tuning);
  const pullTicks: number[] = [];
  try {
    while (round.outcome === 'playing' && round.sim.tick < MAX_TICKS) {
      if (round.settled) {
        // Settled with nothing left to pull: these pins do not finish the level.
        if (pullTicks.length === order.length) break;
        round.pull(order[pullTicks.length]!);
        pullTicks.push(round.sim.tick);
      }
      round.step();
    }
    return { outcome: round.outcome, inCup: round.inCup, pullTicks, ticks: round.sim.tick };
  } finally {
    round.sim.free();
  }
}
