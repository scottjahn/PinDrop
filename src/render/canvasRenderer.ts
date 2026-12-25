import { BOARD } from '../sim/board.ts';
import { CUP_RADIUS, type Layout, PIN_RADIUS, type Point, WALL_RADIUS } from '../sim/level.ts';
import type { Pin, Simulation } from '../sim/simulation.ts';
import type { Highlight, Renderer } from './renderer.ts';
import { fitBoard, type Viewport } from './viewport.ts';

const COLOURS = {
  board: '#17343d',
  wall: '#2f5a66',
  pin: '#f2b84b',
  pressedPin: '#ffd98a',
  cup: '#fff4e0',
  grey: '#8fa3a8',
  mark: '#ffffff',
  balls: ['#ff6b5e', '#57c7e3', '#7ed08a'],
} as const;

const RING_RADIUS = 0.4;

export class CanvasRenderer implements Renderer {
  view: Viewport = fitBoard(1, 1);
  readonly #ctx: CanvasRenderingContext2D;
  /** Walls and cup, drawn once and copied every frame. */
  readonly #backdrop = document.createElement('canvas');
  #backdropLayout: Layout | undefined;
  /** One picture for each colour, then the grey one. */
  #ballPictures: HTMLCanvasElement[] = [];
  #ballRadius = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.#ctx = context(canvas);
  }

  resize(width: number, height: number): void {
    const { canvas } = this.#ctx;
    canvas.width = this.#backdrop.width = width;
    canvas.height = this.#backdrop.height = height;
    this.view = fitBoard(width, height);
    // Both were made for the old size.
    this.#backdropLayout = undefined;
    this.#ballRadius = 0;
  }

  draw(sim: Simulation, blend: number, highlight: Highlight): void {
    const ctx = this.#ctx;
    if (this.#backdropLayout !== sim.layout) this.#drawBackdrop(sim.layout);
    if (this.#ballRadius !== sim.tuning.ballRadius) this.#drawBallPictures(sim.tuning.ballRadius);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.drawImage(this.#backdrop, 0, 0);

    // Balls and pins that leave the board must not show around it.
    ctx.save();
    this.#useBoardUnits(ctx);
    ctx.beginPath();
    ctx.rect(0, 0, BOARD.width, BOARD.height);
    ctx.clip();
    sim.pins.forEach((pin, i) => drawPin(ctx, pin, blend, i === highlight.pin));
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.#drawBalls(sim, blend);
    if (highlight.ball !== -1) this.#markBall(sim, highlight.ball);
    ctx.restore();
  }

  #drawBalls({ positions, previousPositions, coloured, out }: Simulation, blend: number): void {
    const { scale, x: left, y: top } = this.view;
    const half = this.#ballPictures[0]!.width / 2;
    for (let i = 0; i < positions.length; i += 2) {
      const ball = i / 2;
      if (out[ball]) continue;
      const x = mix(previousPositions[i]!, positions[i]!, blend);
      const y = mix(previousPositions[i + 1]!, positions[i + 1]!, blend);
      const picture = this.#ballPictures[coloured[ball] ? ball % COLOURS.balls.length : COLOURS.balls.length]!;
      this.#ctx.drawImage(picture, left + x * scale - half, top + y * scale - half);
    }
  }

  #markBall({ positions, tuning }: Simulation, ball: number): void {
    const ctx = this.#ctx;
    this.#useBoardUnits(ctx);
    ctx.beginPath();
    ctx.arc(positions[ball * 2]!, positions[ball * 2 + 1]!, tuning.ballRadius + 0.12, 0, Math.PI * 2);
    ctx.strokeStyle = COLOURS.mark;
    ctx.lineWidth = 0.1;
    ctx.stroke();
  }

  #drawBackdrop(layout: Layout): void {
    const ctx = context(this.#backdrop);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    this.#useBoardUnits(ctx);

    ctx.beginPath();
    ctx.roundRect(0, 0, BOARD.width, BOARD.height, 0.5);
    ctx.fillStyle = COLOURS.board;
    ctx.fill();
    // Walls may run on past the edge of the board.
    ctx.save();
    ctx.clip();
    for (const wall of layout.walls) line(ctx, wall, COLOURS.wall, WALL_RADIUS);
    line(ctx, layout.cup, COLOURS.cup, CUP_RADIUS);
    ctx.restore();
    this.#backdropLayout = layout;
  }

  /** Copying a picture of a ball is much faster than drawing a circle each time. */
  #drawBallPictures(radius: number): void {
    const size = Math.max(2, Math.ceil(radius * 2 * this.view.scale) + 2);
    this.#ballPictures = [...COLOURS.balls, COLOURS.grey].map((colour) => {
      const picture = document.createElement('canvas');
      picture.width = picture.height = size;
      const ctx = context(picture);
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, radius * this.view.scale * 0.97, 0, Math.PI * 2);
      ctx.fillStyle = colour;
      ctx.fill();
      return picture;
    });
    this.#ballRadius = radius;
  }

  #useBoardUnits(ctx: CanvasRenderingContext2D): void {
    const { scale, x, y } = this.view;
    ctx.setTransform(scale, 0, 0, scale, x, y);
  }
}

function drawPin(ctx: CanvasRenderingContext2D, pin: Pin, blend: number, pressed: boolean): void {
  const travel = mix(pin.previousTravel, pin.travel, blend);
  const progress = travel / pin.length;
  if (progress >= 1) return;

  const along = ([x, y]: Point): Point => [x + pin.direction[0] * travel, y + pin.direction[1] * travel];
  const handle = along(pin.handle);
  const colour = pressed ? COLOURS.pressedPin : COLOURS.pin;
  // Fades over the last part of the slide instead of vanishing.
  ctx.globalAlpha = Math.min(1, (1 - progress) / 0.3);
  line(ctx, [along(pin.tip), handle], colour, PIN_RADIUS);
  ctx.beginPath();
  ctx.arc(...handle, RING_RADIUS, 0, Math.PI * 2);
  ctx.fillStyle = COLOURS.board;
  ctx.fill();
  ctx.lineWidth = 0.2;
  ctx.stroke();
}

function line(ctx: CanvasRenderingContext2D, points: readonly Point[], colour: string, radius: number): void {
  ctx.beginPath();
  for (const point of points) ctx.lineTo(...point);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = colour;
  ctx.lineWidth = radius * 2;
  ctx.stroke();
}

function mix(from: number, to: number, blend: number): number {
  return from + (to - from) * blend;
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw the game');
  return ctx;
}
