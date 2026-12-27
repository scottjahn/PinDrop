import type { Cup, Level, Point } from './level.ts';
import { PIECE, Simulation, TICKS_PER_SECOND } from './simulation.ts';
import type { Tuning } from './tuning.ts';

/**
 * Three ways to lose: a "grey" ball got into a cup, a ball got into the "wrong" cup, or the
 * round fell "short" because too few balls can still get where they should.
 */
export type Outcome = 'playing' | 'won' | 'grey' | 'wrong' | 'short';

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
  /** For each cup, the balls in it now that count. */
  inCups: number[];
  /** The ball that lost the round by getting into a cup, or -1. */
  culprit = -1;
  #stillTicks = 0;
  #ticksSincePull = 0;

  constructor(level: Level, tuning: Readonly<Tuning>, sim: Simulation = new Simulation(level, tuning)) {
    this.level = level;
    this.sim = sim;
    this.inCups = level.cups.map(() => 0);
  }

  /** An independent copy that carries on exactly as this one would. */
  fork(): Round {
    const copy = new Round(this.level, this.sim.tuning, this.sim.fork());
    copy.outcome = this.outcome;
    copy.inCups = [...this.inCups];
    copy.culprit = this.culprit;
    copy.#stillTicks = this.#stillTicks;
    copy.#ticksSincePull = this.#ticksSincePull;
    return copy;
  }

  /** Whether the balls have come to rest, or have had long enough to. */
  get settled(): boolean {
    return this.#stillTicks >= SETTLE_TICKS || this.#ticksSincePull >= PATIENCE_TICKS;
  }

  /** The pins that could be pulled now. */
  get choices(): number[] {
    return this.sim.pins.flatMap((_, pin) => (this.sim.canPull(pin) ? [pin] : []));
  }

  /** Returns false if the pin is already out or blocked, or the round is over. */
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
    const culprit = this.#lookInCups();
    if (this.outcome !== 'playing') return;
    this.culprit = culprit;
    this.outcome = this.#judge();
  }

  #judge(): Outcome {
    if (this.culprit !== -1) return this.sim.pieces[this.culprit] === PIECE.grey ? 'grey' : 'wrong';
    const { cups } = this.level;
    if (this.settled && cups.every(({ target }, i) => this.inCups[i]! >= target)) return 'won';
    if (cups.some((cup) => this.#couldReach(cup) < cup.target)) return 'short';
    if (this.settled && this.choices.length === 0) return 'short';
    return 'playing';
  }

  /** The most balls a cup could still end up with. Grey balls may yet get the right colour. */
  #couldReach(cup: Cup): number {
    const { pieces, out } = this.sim;
    let count = 0;
    pieces.forEach((piece, i) => {
      if (!out[i] && (piece === PIECE.grey || accepts(cup, piece))) count++;
    });
    return count;
  }

  /** Counts the balls in each cup. Returns the first that should not be where it is, or -1. */
  #lookInCups(): number {
    const { positions, pieces, out } = this.sim;
    let culprit = -1;
    this.level.cups.forEach((cup, i) => {
      let count = 0;
      for (let ball = 0; ball < out.length; ball++) {
        const piece = pieces[ball]!;
        if (out[ball] || piece === PIECE.bomb) continue;
        if (!isInside(cup.outline, positions[ball * 2]!, positions[ball * 2 + 1]!)) continue;
        if (accepts(cup, piece)) count++;
        else if (culprit === -1) culprit = ball;
      }
      this.inCups[i] = count;
    });
    return culprit;
  }
}

function accepts({ colour }: Cup, piece: number): boolean {
  if (piece === PIECE.grey || piece === PIECE.bomb) return false;
  return colour === undefined || piece === PIECE[colour];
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
