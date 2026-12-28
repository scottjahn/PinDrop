import { CanvasRenderer } from '../render/canvasRenderer.ts';
import { FixedClock } from '../render/clock.ts';
import type { Highlight, Renderer } from '../render/renderer.ts';
import { toBoard, type Viewport } from '../render/viewport.ts';
import type { Simulation } from '../sim/simulation.ts';
import type { Point } from '../sim/level.ts';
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
  /** A pin to suggest, or -1. */
  readonly hintPin?: number;
  /** Runs after each frame is drawn. */
  afterFrame(): void;
}

/** How long a pin that is blocked shakes, and how far, in board units. */
const SHAKE_MS = 320;
const SHAKE_REACH = 0.14;
/** How long the mark on a suggested pin takes to grow and shrink. */
const PULSE_MS = 1100;
/** How long a new board takes to appear. It can be played from the first moment. */
const APPEAR_MS = 180;

/** The board on the page. It runs, draws and passes touches to one Playable at a time. */
export class Stage {
  readonly meter = new FrameMeter();
  /** Leaves out movement that is only for looks. */
  lessMotion = false;
  /** The pin chosen with the keyboard, or -1. */
  chosenPin = -1;
  readonly #canvas = find('board', HTMLCanvasElement);
  readonly #renderer: Renderer;
  readonly #input: PinInput;
  #clock = new FixedClock();
  #playing: Playable | undefined;
  /** Kept apart from `#playing`, which may already have moved on to its next simulation. */
  #sim: Simulation | undefined;
  #lastFrame = 0;
  /** The next frame, while the board is running. */
  #nextFrame: number | undefined;
  #stuck: { pin: number; blocker: number; since: number } | undefined;

  constructor() {
    const area = find('stage', HTMLElement);
    this.#renderer = new CanvasRenderer(this.#canvas);
    this.#input = new PinInput({
      canvas: this.#canvas,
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
    this.chosenPin = -1;
    const old = this.#sim;
    this.#playing = next;
    this.#sim = next.sim;
    old?.free();
    this.#clock = new FixedClock();
    this.meter.take();
    this.resume();
  }

  /** Lets the board fade in, for when it is not the same one as before. */
  appear(): void {
    if (!this.lessMotion) this.#canvas.animate({ opacity: [0, 1] }, { duration: APPEAR_MS, easing: 'ease-out' });
  }

  celebrate(at: Point): void {
    if (!this.lessMotion) this.#renderer.burst('win', at);
  }

  /** Freezes the board until `resume`. */
  pause(): void {
    if (this.#nextFrame !== undefined) cancelAnimationFrame(this.#nextFrame);
    this.#nextFrame = undefined;
    this.#input.release();
  }

  resume(): void {
    if (this.#nextFrame !== undefined || !this.#playing) return;
    this.#lastFrame = performance.now();
    this.#nextFrame = requestAnimationFrame(this.#frame);
  }

  /** Moves the keyboard's choice to the next pin that is still in place, or with -1 the one before. */
  choosePin(step: 1 | -1): void {
    const { pins } = this.#playing!.sim;
    const order = this.#readingOrder().filter((pin) => !pins[pin]!.pulled);
    const at = order.indexOf(this.chosenPin);
    const next = at === -1 ? (step === 1 ? 0 : -1) : (at + step) % order.length;
    this.chosenPin = order.at(next) ?? -1;
  }

  /** Pulls the pin chosen with the keyboard. */
  pullChosen(): void {
    if (this.chosenPin === -1 || !this.#playing?.acceptsPulls) return;
    const pin = this.chosenPin;
    this.#pull(pin);
    if (this.#playing.sim.pins[pin]!.pulled) this.chosenPin = -1;
  }

  /** Where a pin comes when they are read like text, starting from 0. */
  placeOf(pin: number): number {
    return this.#readingOrder().indexOf(pin);
  }

  #readingOrder(): number[] {
    const { pins } = this.#playing!.sim;
    const rings = pins.map(({ handle: [x, y] }, pin) => ({ x, y, pin }));
    return rings.toSorted((a, b) => a.y - b.y || a.x - b.x).map(({ pin }) => pin);
  }

  #frame = (now: number): void => {
    const elapsed = Math.max(0, now - this.#lastFrame);
    this.#lastFrame = now;
    const start = performance.now();
    for (let ticks = this.#clock.advance(elapsed); ticks > 0; ticks--) this.#playing?.step();
    const stepped = performance.now();
    this.#draw();
    this.meter.add(elapsed, stepped - start, performance.now() - stepped);
    // Before anything below can pause the board.
    this.#nextFrame = requestAnimationFrame(this.#frame);
    this.#playing?.afterFrame();
  };

  #pull(pin: number): void {
    if (!this.#playing) return;
    const { sim } = this.#playing;
    if (this.#playing.pull(pin)) {
      if (!this.lessMotion) this.#renderer.burst('pull', sim.pins[pin]!.handle);
      return;
    }
    const blocker = sim.blockerOf(pin);
    if (blocker !== -1) this.#stuck = { pin, blocker, since: performance.now() };
  }

  #draw(): void {
    if (!this.#playing) return;
    const { sim, markedBall, hintPin = -1 } = this.#playing;
    this.#renderer.draw(sim, this.#clock.blend, {
      pin: this.#input.pressed === -1 ? this.#input.hovered : this.#input.pressed,
      ball: markedBall,
      stuck: this.#shake(),
      chosen: this.chosenPin,
      hint: hintPin,
      pulse: this.lessMotion ? 1 : (1 - Math.cos((performance.now() / PULSE_MS) * Math.PI * 2)) / 2,
      lessMotion: this.lessMotion,
    });
  }

  /** Where a pin that will not move is in its shake. */
  #shake(): Highlight['stuck'] {
    if (!this.#stuck) return undefined;
    const age = (performance.now() - this.#stuck.since) / SHAKE_MS;
    if (age >= 1) this.#stuck = undefined;
    const reach = this.lessMotion ? 0 : SHAKE_REACH;
    return this.#stuck && { ...this.#stuck, offset: Math.abs(Math.sin(age * Math.PI * 3)) * (1 - age) * reach };
  }
}
