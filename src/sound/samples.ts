/**
 * Every sound in the game, made from sine waves and noise. Nothing is recorded or downloaded, and
 * the same code always makes the same sound.
 */
export const SAMPLE_RATE = 32_000;

export type SoundName =
  | 'knock' | 'pull' | 'stuck' | 'blast' | 'burn' | 'bump' | 'warp' | 'colour' | 'land' | 'full' | 'won' | 'lost' | 'tap';

/** How loud each sound is next to the others. */
export const VOLUMES: Readonly<Record<SoundName, number>> = {
  knock: 0.3, pull: 0.3, stuck: 0.5, blast: 0.9, burn: 0.16, bump: 0.32, warp: 0.2, colour: 0.16, land: 0.34, full: 0.42,
  won: 0.55, lost: 0.45, tap: 0.22,
};

interface Tone {
  /** Seconds from the start. */
  readonly at?: number;
  readonly hz: number;
  /** Where the pitch slides to by the end. */
  readonly to?: number;
  readonly seconds: number;
  readonly loud?: number;
  /** Seconds to reach full loudness. */
  readonly attack?: number;
}

interface Noise {
  readonly at?: number;
  readonly seconds: number;
  readonly loud?: number;
  readonly attack?: number;
  /** Takes off what is above this pitch, sliding to `to` by the end. */
  readonly below: number;
  readonly to?: number;
  /** Takes off what is under this pitch. */
  readonly above?: number;
}

/** Long enough to hide the edge of a sound, which would click. */
const EDGE = 0.004;

class Sketch {
  readonly #out: Float32Array<ArrayBuffer>;
  #seed = 1;

  constructor(seconds: number) {
    this.#out = new Float32Array(Math.ceil(seconds * SAMPLE_RATE));
  }

  tone({ at = 0, hz, to = hz, seconds, loud = 1, attack = 0.001 }: Tone): this {
    let turn = 0;
    this.#paint(at, seconds, (time) => {
      turn += (hz * (to / hz) ** (time / seconds)) / SAMPLE_RATE;
      return Math.sin(turn * Math.PI * 2) * loud * swell(time, seconds, attack);
    });
    return this;
  }

  noise({ at = 0, seconds, loud = 1, attack = 0.001, below, to = below, above = 20 }: Noise): this {
    let low = 0;
    let rumble = 0;
    this.#paint(at, seconds, (time) => {
      low += (this.#random() - low) * smoothing(below * (to / below) ** (time / seconds));
      rumble += (low - rumble) * smoothing(above);
      return (low - rumble) * loud * swell(time, seconds, attack);
    });
    return this;
  }

  /** The finished sound, as loud as it can be, with a soft end. */
  finish(): Float32Array<ArrayBuffer> {
    const out = this.#out;
    const peak = out.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
    const edge = EDGE * SAMPLE_RATE;
    return out.map((value, i) => (value / peak) * Math.min(1, (out.length - 1 - i) / edge));
  }

  #paint(at: number, seconds: number, wave: (time: number) => number): void {
    const start = Math.round(at * SAMPLE_RATE);
    const end = Math.min(this.#out.length, start + Math.round(seconds * SAMPLE_RATE));
    for (let i = start; i < end; i++) this.#out[i]! += wave((i - start) / SAMPLE_RATE);
  }

  /** From -1 to 1. */
  #random(): number {
    this.#seed = (Math.imul(this.#seed, 1_103_515_245) + 12_345) >>> 0;
    return this.#seed / 2 ** 31 - 1;
  }
}

/** Loudness that rises quickly and then dies away, like something that was struck. */
function swell(time: number, seconds: number, attack: number): number {
  return Math.min(1, time / attack) * Math.exp((-5 * time) / seconds);
}

function smoothing(hz: number): number {
  return 1 - Math.exp((-2 * Math.PI * hz) / SAMPLE_RATE);
}

/** A struck bar of wood: the note itself, and a short, higher ring on top. */
function strike(sketch: Sketch, hz: number, at = 0, seconds = 0.4, loud = 1): Sketch {
  return sketch
    .tone({ at, hz, seconds, loud })
    .tone({ at, hz: hz * 3.93, seconds: seconds * 0.35, loud: loud * 0.28 })
    .tone({ at, hz: hz * 9.2, seconds: seconds * 0.12, loud: loud * 0.1 });
}

/** Notes that the tunes are made from, in hertz. */
const C4 = 261.63, E4 = 329.63, G4 = 392, C5 = 523.25, E5 = 659.26, G5 = 783.99, C6 = 1046.5;

const RECIPES: Readonly<Record<SoundName, () => Sketch>> = {
  // Two glass marbles.
  knock: () =>
    new Sketch(0.07)
      .tone({ hz: 2150, seconds: 0.06 })
      .tone({ hz: 3480, seconds: 0.045, loud: 0.6 })
      .tone({ hz: 5210, seconds: 0.025, loud: 0.35 })
      .noise({ seconds: 0.008, loud: 0.5, below: 9000, above: 1500 }),
  // Metal sliding out, and then its ring.
  pull: () =>
    new Sketch(0.32)
      .noise({ seconds: 0.2, loud: 1.4, attack: 0.05, below: 2200, to: 8000, above: 1200 })
      .tone({ at: 0.07, hz: 1865, seconds: 0.25, loud: 0.3 })
      .tone({ at: 0.07, hz: 2960, seconds: 0.18, loud: 0.16 }),
  stuck: () =>
    new Sketch(0.24)
      .tone({ hz: 260, to: 190, seconds: 0.09 })
      .noise({ seconds: 0.02, loud: 0.5, below: 2500 })
      .tone({ at: 0.1, hz: 230, to: 165, seconds: 0.12 })
      .noise({ at: 0.1, seconds: 0.02, loud: 0.5, below: 2500 }),
  // A phone cannot play the low part, so the noise has to carry it there.
  blast: () =>
    new Sketch(0.75)
      .tone({ hz: 170, to: 42, seconds: 0.6 })
      .noise({ seconds: 0.7, loud: 2.6, below: 3200, to: 260 })
      .noise({ seconds: 0.05, loud: 0.8, below: 9000, above: 900 }),
  burn: () => new Sketch(0.3).noise({ seconds: 0.3, attack: 0.02, below: 7500, to: 3000, above: 1800 }),
  bump: () =>
    new Sketch(0.24)
      .tone({ hz: 300, to: 640, seconds: 0.22 })
      .tone({ hz: 600, to: 1280, seconds: 0.12, loud: 0.35 }),
  warp: () =>
    new Sketch(0.26)
      .tone({ hz: 420, to: 1500, seconds: 0.24, attack: 0.03 })
      .tone({ hz: 425, to: 1540, seconds: 0.24, attack: 0.05, loud: 0.7 }),
  colour: () => new Sketch(0.1).tone({ hz: 520, to: 860, seconds: 0.09, attack: 0.004 }),
  // The lowest note. Higher ones are the same sound played faster.
  land: () => strike(new Sketch(0.3), C4, 0, 0.3),
  full: () => strike(strike(new Sketch(0.55), G5, 0, 0.4, 0.8), C6, 0.09, 0.45),
  won: () => {
    const sketch = new Sketch(1.3);
    [C5, E5, G5, C6].forEach((hz, i) => strike(sketch, hz, i * 0.1, 0.5, 0.8));
    for (const hz of [C5, G5, C6 * 1.26]) strike(sketch, hz, 0.42, 0.85, 0.7);
    return sketch;
  },
  // Sorry, but not harsh: it will be heard often.
  lost: () => strike(strike(new Sketch(0.65), E4, 0, 0.3, 0.8), C4 * 0.89, 0.15, 0.5),
  tap: () =>
    new Sketch(0.05)
      .tone({ hz: G4 * 2.4, seconds: 0.04 })
      .noise({ seconds: 0.006, loud: 0.4, below: 5000, above: 800 }),
};

export const SOUND_NAMES = Object.keys(RECIPES) as SoundName[];

/** The sound as a list of samples from -1 to 1, for a rate of `SAMPLE_RATE`. */
export function makeSound(name: SoundName): Float32Array<ArrayBuffer> {
  return RECIPES[name]().finish();
}
