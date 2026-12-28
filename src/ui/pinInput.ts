import type { Point } from '../sim/level.ts';
import type { Pin } from '../sim/simulation.ts';

/** How near a finger must be to a pin, in CSS pixels: half of a comfortable 48 pixel target. */
const REACH = 24;
/** A finger that moves less than this is a tap, and more is a swipe. */
const SWIPE = 14;

/** The nearest pin still in place within `reach` of the point, or -1. */
export function pickPin(pins: readonly Pin[], point: Point, reach: number): number {
  let nearest = -1;
  let best = reach;
  pins.forEach((pin, i) => {
    if (pin.pulled) return;
    const gap = distanceToPin(pin, point);
    if (gap <= best) {
      best = gap;
      nearest = i;
    }
  });
  return nearest;
}

function distanceToPin({ tip, direction, length }: Pin, [x, y]: Point): number {
  const along = (x - tip[0]) * direction[0] + (y - tip[1]) * direction[1];
  const nearest = Math.max(0, Math.min(length, along));
  return Math.hypot(x - tip[0] - direction[0] * nearest, y - tip[1] - direction[1] * nearest);
}

interface PinInputOptions {
  readonly canvas: HTMLCanvasElement;
  readonly pins: () => readonly Pin[];
  /** Turns a spot on the canvas, in CSS pixels, into board units. */
  readonly toBoard: (x: number, y: number) => Point;
  /** CSS pixels per board unit. */
  readonly scale: () => number;
  readonly pull: (pin: number) => void;
}

/**
 * Pulls a pin when it is tapped, or swiped the way it slides. Swiping it any other way does
 * nothing, so a player can change their mind.
 */
export class PinInput {
  /** The pin being pressed, or -1. */
  pressed = -1;
  /** The pin under the mouse, or -1. */
  hovered = -1;
  readonly #options: PinInputOptions;
  #pointer = -1;
  #start: Point = [0, 0];

  constructor(options: PinInputOptions) {
    this.#options = options;
    const { canvas } = options;
    canvas.addEventListener('pointerdown', this.#down);
    canvas.addEventListener('pointermove', this.#move);
    canvas.addEventListener('pointerup', this.#up);
    canvas.addEventListener('pointercancel', this.#cancel);
    canvas.addEventListener('pointerleave', () => this.#hover(-1));
  }

  /** Forgets the current press. */
  release(): void {
    this.#hover(-1);
    this.pressed = -1;
    this.#pointer = -1;
  }

  #down = (event: PointerEvent): void => {
    if (this.pressed !== -1 || event.button !== 0) return;
    const { pins, toBoard, scale, canvas } = this.#options;
    this.pressed = pickPin(pins(), toBoard(event.offsetX, event.offsetY), REACH / scale());
    if (this.pressed === -1) return;
    this.#pointer = event.pointerId;
    this.#start = [event.clientX, event.clientY];
    canvas.setPointerCapture(event.pointerId);
  };

  #hover(pin: number): void {
    this.hovered = pin;
    this.#options.canvas.style.cursor = pin === -1 ? '' : 'pointer';
  }

  #move = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && this.pressed === -1) {
      const { pins, toBoard, scale } = this.#options;
      this.#hover(pickPin(pins(), toBoard(event.offsetX, event.offsetY), REACH / scale()));
    }
    if (event.pointerId !== this.#pointer) return;
    const { direction } = this.#options.pins()[this.pressed]!;
    const [x, y] = this.#moved(event);
    if (x * direction[0] + y * direction[1] >= SWIPE) this.#pull();
  };

  #up = (event: PointerEvent): void => {
    if (event.pointerId !== this.#pointer) return;
    if (Math.hypot(...this.#moved(event)) < SWIPE) this.#pull();
    else this.release();
  };

  #cancel = (event: PointerEvent): void => {
    if (event.pointerId === this.#pointer) this.release();
  };

  #moved(event: PointerEvent): Point {
    return [event.clientX - this.#start[0], event.clientY - this.#start[1]];
  }

  #pull(): void {
    const pin = this.pressed;
    this.release();
    this.#options.pull(pin);
  }
}
