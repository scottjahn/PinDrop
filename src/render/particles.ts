import type { Point } from '../sim/level.ts';
import { TICKS_PER_SECOND } from '../sim/simulation.ts';

/** Bits that fly about and fade. They are only for looks, and pass through everything. */
export type Burst = 'pull' | 'blast' | 'burn' | 'warp' | 'win';

interface Bit {
  /** In ticks. */
  readonly born: number;
  readonly life: number;
  readonly from: Point;
  /** Board units per second, at the start. */
  readonly speed: Point;
  /** How quickly the air stops it. */
  readonly drag: number;
  readonly gravity: number;
  readonly size: number;
  /** How much of its size it gains over its life. */
  readonly growth: number;
  readonly colour: string;
  /** Turns per second for paper, which flutters. 0 is for round bits. */
  readonly spin: number;
}

/** When there are more, the oldest go first. */
const MOST = 220;

const CONFETTI = ['#ff6b5e', '#57c7e3', '#7ed08a', '#f2b84b', '#fff4e0'];

export class Particles {
  #bits: Bit[] = [];

  clear(): void {
    this.#bits = [];
  }

  /** `now` is in ticks, and `colour` is for the kinds that come in more than one. */
  burst(kind: Burst, from: Point, now: number, colour = '#ffd35c'): void {
    const add = (count: number, make: (i: number) => Partial<Bit> & { readonly speed: Point }): void => {
      for (let i = 0; i < count; i++) {
        this.#bits.push({
          born: now, life: seconds(0.3, 0.6), from, drag: 3, gravity: 0, size: random(0.03, 0.07), growth: -1, colour,
          spin: 0, ...make(i),
        });
      }
    };
    if (kind === 'pull') add(9, () => ({ speed: anyWay(2, 5) }));
    if (kind === 'warp') add(3, () => ({ speed: anyWay(1.5, 4) }));
    if (kind === 'burn') {
      add(3, () => ({ speed: [random(-0.6, 0.6), random(-2.5, -1)], size: random(0.08, 0.14), growth: 1, colour: '#9fb0b466' }));
      add(3, () => ({ speed: [random(-2, 2), random(-5, -2)], gravity: 9 }));
    }
    if (kind === 'blast') {
      add(9, () => ({ speed: anyWay(1, 4), life: seconds(0.5, 1), size: random(0.2, 0.35), growth: 0.8, colour: '#5d71774d' }));
      add(24, (i) => ({
        speed: anyWay(5, 15), life: seconds(0.35, 0.8), gravity: 10, size: random(0.05, 0.11),
        colour: i % 3 === 0 ? '#ff7a1a' : '#ffd35c',
      }));
    }
    if (kind === 'win') {
      add(70, (i) => ({
        speed: [random(-6, 6), random(-19, -8)], life: seconds(1.1, 2), drag: 1.6, gravity: 9, size: random(0.09, 0.15),
        growth: 0, colour: CONFETTI[i % CONFETTI.length]!, spin: random(0.8, 2.2),
      }));
    }
    if (this.#bits.length > MOST) this.#bits.splice(0, this.#bits.length - MOST);
  }

  draw(ctx: CanvasRenderingContext2D, now: number): void {
    if (this.#bits.length === 0) return;
    this.#bits = this.#bits.filter(({ born, life }) => now < born + life);
    for (const { born, life, from, speed, drag, gravity, size, growth, colour, spin } of this.#bits) {
      const time = (now - born) / TICKS_PER_SECOND;
      const age = (now - born) / life;
      // Worked out afresh each time, so nothing has to run between frames, or while paused.
      const slide = (1 - Math.exp(-drag * time)) / drag;
      const x = from[0] + speed[0] * slide;
      const y = from[1] + speed[1] * slide + (gravity * time * time) / 2;
      const radius = size * (1 + growth * age);
      ctx.globalAlpha = Math.min(1, (1 - age) * 2);
      ctx.fillStyle = colour;
      if (spin === 0) {
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0, radius), 0, Math.PI * 2);
        ctx.fill();
      } else {
        const turn = time * spin * Math.PI * 2;
        const height = radius * (0.25 + Math.abs(Math.cos(turn)) * 1.1);
        ctx.fillRect(x - radius + Math.sin(turn) * 0.12, y - height, radius * 2, height * 2);
      }
    }
    ctx.globalAlpha = 1;
  }
}

function random(least: number, most: number): number {
  return least + Math.random() * (most - least);
}

/** A random length of time, in ticks. */
function seconds(least: number, most: number): number {
  return random(least, most) * TICKS_PER_SECOND;
}

function anyWay(slowest: number, fastest: number): Point {
  const angle = random(0, Math.PI * 2);
  const speed = random(slowest, fastest);
  return [Math.cos(angle) * speed, Math.sin(angle) * speed];
}
