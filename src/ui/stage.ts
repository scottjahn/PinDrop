import { CanvasRenderer } from '../render/canvasRenderer.ts';
import { FixedClock } from '../render/clock.ts';
import type { Highlight, Renderer } from '../render/renderer.ts';
import { toBoard, type Viewport } from '../render/viewport.ts';
import type { Simulation } from '../sim/simulation.ts';
import { find } from './dom.ts';
import { FrameMeter } from './frameMeter.ts';
import { PinInput } from './pinInput.ts';

/** Whatever is being played on the board. */
export interface Playable {
  readonly sim: Simulation;
  /** Runs one tick. */
  step(): void;
  /** Returns false if the pin did not move. */
  pull(pin: number): boolean;
  readonly acceptsPulls: boolean;
  /** A ball to point out, or -1. */
  readonly markedBall: number;
  /** Runs after each frame is drawn. */
  afterFrame(): void;
}

/** How long a pin that is blocked shakes, and how far, in board units. */
const SHAKE_MS = 320;
const SHAKE_REACH = 0.14;

/** The board on the page. It runs, draws and passes touches to one Playable at a time. */
export class Stage {
  readonly meter = new FrameMeter();
  readonly #renderer: Renderer;
  readonly #input: PinInput;
  #clock = new FixedClock();
  #playing: Playable | undefined;
  /** Kept apart from `#playing`, which may already have moved on to its next simulation. */
  #sim: Simulation | undefined;
  #lastFrame = 0;
  #stuck: { pin: number; blocker: number; since: number } | undefined;

  constructor() {
    const area = find('stage', HTMLElement);
    const canvas = find('board', HTMLCanvasElement);
    this.#renderer = new CanvasRenderer(canvas);
    this.#input = new PinInput({
      canvas,
      pins: () => (this.#playing?.acceptsPulls ? this.#playing.sim.pins : []),
      toBoard: (x, y) => toBoard(this.#renderer.view, x * devicePixelRatio, y * devicePixelRatio),
      scale: () => this.#renderer.view.scale / devicePixelRatio,
      pull: (pin) => this.#pull(pin),
    });

    new ResizeObserver(() => {
      // Match the screen's real pixels so that edges stay sharp.
      this.#renderer.resize(
        Math.max(1, Math.round(area.clientWidth * devicePixelRatio)),
        Math.max(1, Math.round(area.clientHeight * devicePixelRatio)),
      );
      this.#draw();
    }).observe(area);
  }

  /** Where the board is on the canvas. */
  get view(): Viewport {
    return this.#renderer.view;
  }

  /** Starts on a new simulation, and frees the old one. */
  play(next: Playable): void {
    this.#input.release();
    this.#stuck = undefined;
    const old = this.#sim;
    this.#playing = next;
    this.#sim = next.sim;
    old?.free();
    this.#clock = new FixedClock();
    this.meter.take();
    if (old) return;
    this.#lastFrame = performance.now();
    requestAnimationFrame(this.#frame);
  }

  #frame = (now: number): void => {
    const elapsed = Math.max(0, now - this.#lastFrame);
    this.#lastFrame = now;
    const start = performance.now();
    for (let ticks = this.#clock.advance(elapsed); ticks > 0; ticks--) this.#playing?.step();
    const stepped = performance.now();
    this.#draw();
    this.meter.add(elapsed, stepped - start, performance.now() - stepped);
    this.#playing?.afterFrame();
    requestAnimationFrame(this.#frame);
  };

  #pull(pin: number): void {
    if (!this.#playing || this.#playing.pull(pin)) return;
    const blocker = this.#playing.sim.blockerOf(pin);
    if (blocker !== -1) this.#stuck = { pin, blocker, since: performance.now() };
  }

  #draw(): void {
    if (!this.#playing) return;
    const { sim, markedBall } = this.#playing;
    this.#renderer.draw(sim, this.#clock.blend, { pin: this.#input.pressed, ball: markedBall, stuck: this.#shake() });
  }

  /** Where a pin that will not move is in its shake. */
  #shake(): Highlight['stuck'] {
    if (!this.#stuck) return undefined;
    const age = (performance.now() - this.#stuck.since) / SHAKE_MS;
    if (age >= 1) this.#stuck = undefined;
    return this.#stuck && { ...this.#stuck, offset: Math.abs(Math.sin(age * Math.PI * 3)) * (1 - age) * SHAKE_REACH };
  }
}
