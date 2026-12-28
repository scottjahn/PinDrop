import type { Round } from '../sim/round.ts';
import { type Effect, PIECE, type Simulation } from '../sim/simulation.ts';
import { BOARD } from '../sim/board.ts';
import { Clatter } from '../sound/clatter.ts';
import type { Player } from '../sound/speaker.ts';

/** Steps up from the lowest note that sound well together in any order. */
const SCALE = [0, 2, 4, 7, 9];
const NOTES = SCALE.length * 3;

/** Ticks before the same kind of thing is heard again. */
const PAUSES = { blast: 3, burn: 4, bump: 5, warp: 4 } as const;
const COLOUR_PAUSE = 3;

/** Turns what happens on the board into sound and vibration. */
export class Feedback {
  readonly #player: Player;
  readonly #vibrate: (pattern: number | number[]) => void;
  #clatter = new Clatter();
  #effectsSeen = 0;
  readonly #lastHeard = new Map<Effect['kind'], number>();
  #greys = 0;
  #coloured = { tick: 0, inARow: 0 };
  /** For each cup, how many notes of the scale have been played. */
  #notes: number[] = [];
  #full: boolean[] = [];

  constructor(player: Player, vibrate: (pattern: number | number[]) => void) {
    this.#player = player;
    this.#vibrate = vibrate;
  }

  /** Forgets the round before. */
  start(sim: Simulation): void {
    this.#clatter = new Clatter();
    this.#effectsSeen = sim.effects.length;
    this.#lastHeard.clear();
    this.#greys = countGreys(sim);
    this.#coloured = { tick: 0, inARow: 0 };
    this.#notes = [];
    this.#full = [];
  }

  /** The player has tried to pull a pin. */
  pulled(moved: boolean): void {
    this.#player.play(moved ? 'pull' : 'stuck');
    this.#vibrate(moved ? 12 : [12, 40, 12]);
  }

  /** Call after every tick. */
  hear(sim: Simulation): void {
    for (const { strength, side, piece } of this.#clatter.listen(sim)) {
      // Every ball has a pitch of its own, so that a pile sounds like many.
      this.#player.play('knock', { volume: strength, side, pitch: 0.8 + 0.5 * ((piece * 0.618) % 1) });
    }
    for (; this.#effectsSeen < sim.effects.length; this.#effectsSeen++) this.#hearEffect(sim.effects[this.#effectsSeen]!);
    this.#hearColours(sim);
  }

  /** Call after every tick of a round. A cup plays its way up a scale as it fills. */
  hearCups({ level, inCups }: Round): void {
    level.cups.forEach(({ target }, cup) => {
      const count = inCups[cup]!;
      const note = Math.floor(Math.min(1, count / target) * NOTES);
      if (count >= target && !this.#full[cup]) {
        this.#full[cup] = true;
        this.#notes[cup] = NOTES;
        this.#player.play('full');
        this.#vibrate(15);
      } else if (note > (this.#notes[cup] ?? 0)) {
        this.#notes[cup] = note;
        this.#player.play('land', { pitch: pitchOf(note - 1) });
      }
    });
  }

  ended(won: boolean): void {
    this.#player.play(won ? 'won' : 'lost');
    this.#vibrate(won ? [20, 60, 40] : 35);
  }

  #hearEffect({ kind, at, tick }: Effect): void {
    if (tick - (this.#lastHeard.get(kind) ?? -Infinity) < PAUSES[kind]) return;
    this.#lastHeard.set(kind, tick);
    this.#player.play(kind, { side: (at[0] / BOARD.width) * 2 - 1, pitch: 0.95 + 0.1 * ((tick * 0.618) % 1) });
    if (kind === 'blast') this.#vibrate(60);
    if (kind === 'bump') this.#vibrate(8);
  }

  /** Colour runs through a pile of grey balls, and climbs as it goes. */
  #hearColours(sim: Simulation): void {
    const greys = countGreys(sim);
    const fewer = greys < this.#greys;
    this.#greys = greys;
    const since = sim.tick - this.#coloured.tick;
    if (!fewer || since < COLOUR_PAUSE) return;
    this.#coloured = { tick: sim.tick, inARow: since > 30 ? 0 : this.#coloured.inARow + 1 };
    this.#player.play('colour', { pitch: pitchOf(Math.min(9, this.#coloured.inARow)) });
  }
}

/** How much faster to play the lowest note to get another one of the scale. */
function pitchOf(note: number): number {
  return 2 ** (Math.floor(note / SCALE.length) + SCALE[note % SCALE.length]! / 12);
}

/** Grey balls that burnt or fell out do not count as coloured. */
function countGreys({ pieces }: Simulation): number {
  return pieces.reduce((count, piece) => count + (piece === PIECE.grey ? 1 : 0), 0);
}
