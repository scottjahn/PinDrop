import { BOARD } from '../sim/board.ts';
import {
  BLAST_RADIUS, BOMB_RADIUS, BUMPER_RADIUS, CUP_RADIUS, LAVA_RADIUS, type Layout, PIN_RADIUS, type Platform,
  PLATFORM_RADIUS, type Point, PORTAL_RADIUS, RING_RADIUS, WALL_RADIUS,
} from '../sim/level.ts';
import { type Effect, PIECE, type Pin, type Simulation, TICKS_PER_SECOND } from '../sim/simulation.ts';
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
  hint: '#fff4e0',
  red: '#ff6b5e',
  blue: '#57c7e3',
  green: '#7ed08a',
  lava: '#ff7a1a',
  lavaGlow: '#ff7a1a40',
  lavaCore: '#ffd35c',
  bomb: '#0a1115',
  bombRim: '#e8504a',
  blast: '#ffd35c',
  /** Signs on the balls, for telling them apart without their colours. */
  redSign: '#7d1f18',
  blueSign: '#0f4a5c',
  bumper: '#f58ac0',
  bumperRim: '#ffd0e6',
  platform: '#8fb8c2',
  portalInside: '#0c1c22',
} as const;

/** One for each pair of portals, and then from the start again. */
const PORTALS = ['#b896ff', '#5fe0c0'];

/** The colours of balls that only have one for looks. */
const MIXED = [COLOURS.red, COLOURS.blue, COLOURS.green];

const EFFECT_TICKS = TICKS_PER_SECOND * 0.35;

export class CanvasRenderer implements Renderer {
  view: Viewport = fitBoard(1, 1);
  readonly #ctx: CanvasRenderingContext2D;
  /** Walls and cup, drawn once and copied every frame. */
  readonly #backdrop = document.createElement('canvas');
  #backdropLayout: Layout | undefined;
  #ballPictures = new Map<string, HTMLCanvasElement>();
  #bombPicture: HTMLCanvasElement | undefined;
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
    const { stuck } = highlight;
    for (const platform of sim.layout.platforms ?? []) {
      drawPlatform(ctx, platform, mix(sim.previousShift, sim.shift, blend));
    }
    sim.pins.forEach((pin, i) => {
      const offset = stuck?.pin === i ? stuck.offset : 0;
      drawPin(ctx, pin, blend, offset, i === highlight.pin || i === stuck?.blocker);
    });
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.#drawPieces(sim, blend);
    this.#useBoardUnits(ctx);
    for (const effect of sim.effects) {
      drawEffect(ctx, effect, (sim.tick + blend - effect.tick) / EFFECT_TICKS, highlight.lessMotion === true);
    }
    ctx.globalAlpha = 1;
    const { chosen = -1, hint = -1, pulse = 1 } = highlight;
    if (hint !== -1) markHint(ctx, sim.pins[hint]!, pulse);
    if (chosen !== -1) markChosen(ctx, sim.pins[chosen]!);
    if (highlight.ball !== -1) this.#markBall(sim, highlight.ball);
    ctx.restore();
  }

  #drawPieces({ positions, previousPositions, pieces, out }: Simulation, blend: number): void {
    const { scale, x: left, y: top } = this.view;
    for (let i = 0; i < positions.length; i += 2) {
      const piece = i / 2;
      if (out[piece]) continue;
      const x = mix(previousPositions[i]!, positions[i]!, blend);
      const y = mix(previousPositions[i + 1]!, positions[i + 1]!, blend);
      const picture =
        pieces[piece] === PIECE.bomb ? this.#bombPicture! : this.#ballPictures.get(ballColour(pieces[piece]!, piece))!;
      const half = picture.width / 2;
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
    for (const path of layout.lava ?? []) {
      line(ctx, path, COLOURS.lavaGlow, LAVA_RADIUS * 1.9);
      line(ctx, path, COLOURS.lava, LAVA_RADIUS);
      line(ctx, path, COLOURS.lavaCore, LAVA_RADIUS * 0.35);
    }
    layout.portals?.forEach((ends, i) => {
      for (const end of ends) drawPortal(ctx, end, PORTALS[i % PORTALS.length]!, i);
    });
    for (const at of layout.bumpers ?? []) drawBumper(ctx, at, 1);
    for (const { outline, colour } of layout.cups) {
      line(ctx, outline, COLOURS[colour ?? 'cup'], CUP_RADIUS);
      if (colour) drawCupSign(ctx, outline, COLOURS[colour]);
    }
    ctx.restore();
    this.#backdropLayout = layout;
  }

  /** Copying a picture of a ball is much faster than drawing a circle each time. */
  #drawBallPictures(radius: number): void {
    this.#ballPictures = new Map(
      [...MIXED, COLOURS.grey].map((colour) => [
        colour,
        this.#makePicture(radius, (ctx) => drawBall(ctx, radius * 0.97, colour)),
      ]),
    );
    this.#bombPicture = this.#makePicture(BOMB_RADIUS * 1.5, drawBomb);
    this.#ballRadius = radius;
  }

  /** A small canvas that reaches `radius` board units each way from its middle. */
  #makePicture(radius: number, paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    const picture = document.createElement('canvas');
    picture.width = picture.height = Math.max(2, Math.ceil(radius * 2 * this.view.scale) + 2);
    const ctx = context(picture);
    ctx.setTransform(this.view.scale, 0, 0, this.view.scale, picture.width / 2, picture.height / 2);
    paint(ctx);
    return picture;
  }

  #useBoardUnits(ctx: CanvasRenderingContext2D): void {
    const { scale, x, y } = this.view;
    ctx.setTransform(scale, 0, 0, scale, x, y);
  }
}

/** `lit` pins are drawn brighter. `offset` is how far a stuck pin has been tugged. */
function drawPin(ctx: CanvasRenderingContext2D, pin: Pin, blend: number, offset: number, lit: boolean): void {
  const travel = mix(pin.previousTravel, pin.travel, blend);
  const progress = travel / pin.length;
  if (progress >= 1) return;

  const shift = travel + offset;
  const along = ([x, y]: Point): Point => [x + pin.direction[0] * shift, y + pin.direction[1] * shift];
  const handle = along(pin.handle);
  const colour = lit ? COLOURS.pressedPin : COLOURS.pin;
  // Fades over the last part of the slide instead of vanishing.
  ctx.globalAlpha = Math.min(1, (1 - progress) / 0.3);
  line(ctx, [along(pin.tip), handle], colour, PIN_RADIUS);
  ctx.beginPath();
  ctx.arc(...handle, RING_RADIUS - 0.1, 0, Math.PI * 2);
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

function ballColour(piece: number, index: number): string {
  if (piece === PIECE.grey) return COLOURS.grey;
  if (piece === PIECE.red) return COLOURS.red;
  if (piece === PIECE.blue) return COLOURS.blue;
  return MIXED[index % MIXED.length]!;
}

/**
 * Red balls have a bar, blue ones a dot, and grey ones are hollow until they get a colour, so that
 * nobody needs to tell the colours apart.
 */
function drawBall(ctx: CanvasRenderingContext2D, radius: number, colour: string): void {
  disc(ctx, 0, 0, radius, colour);
  if (colour === COLOURS.grey) disc(ctx, 0, 0, radius * 0.62, COLOURS.board);
  if (colour === COLOURS.red) line(ctx, [[0, -radius * 0.42], [0, radius * 0.42]], COLOURS.redSign, radius * 0.15);
  if (colour === COLOURS.blue) disc(ctx, 0, 0, radius * 0.34, COLOURS.blueSign);
}

/** A ball on the bottom of a cup, to show which ones it takes. */
function drawCupSign(ctx: CanvasRenderingContext2D, outline: readonly Point[], colour: string): void {
  const xs = outline.map(([x]) => x);
  ctx.save();
  ctx.translate((Math.min(...xs) + Math.max(...xs)) / 2, Math.max(...outline.map(([, y]) => y)));
  disc(ctx, 0, 0, 0.42, COLOURS.board);
  drawBall(ctx, 0.32, colour);
  ctx.restore();
}

// Both marks stay within the ring, because a pin can be right at the edge of the board.

/** Lights up a suggested pin, and fills its ring with a spot that grows and shrinks. */
function markHint(ctx: CanvasRenderingContext2D, pin: Pin, pulse: number): void {
  if (pin.pulled) return;
  drawPin(ctx, pin, 1, 0, true);
  disc(ctx, ...pin.handle, 0.13 + 0.15 * pulse, COLOURS.hint);
}

/** Outlines the pin that the keyboard has chosen. */
function markChosen(ctx: CanvasRenderingContext2D, { handle, tip, pulled }: Pin): void {
  if (pulled) return;
  ctx.beginPath();
  ctx.arc(...handle, RING_RADIUS - 0.03, 0, Math.PI * 2);
  ctx.strokeStyle = COLOURS.mark;
  ctx.lineWidth = 0.1;
  ctx.stroke();
  line(ctx, [tip, handle], COLOURS.mark, 0.03);
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, colour: string): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
}

function drawBomb(ctx: CanvasRenderingContext2D): void {
  line(ctx, [[0.14, -0.26], [0.27, -0.42]], COLOURS.cup, 0.04);
  disc(ctx, 0.29, -0.44, 0.08, COLOURS.blast);
  disc(ctx, 0, 0, BOMB_RADIUS, COLOURS.bombRim);
  disc(ctx, 0, 0, BOMB_RADIUS - 0.07, COLOURS.bomb);
  disc(ctx, -0.12, -0.12, 0.07, COLOURS.grey);
}

function drawBumper(ctx: CanvasRenderingContext2D, [x, y]: Point, size: number): void {
  disc(ctx, x, y, BUMPER_RADIUS * size, COLOURS.bumperRim);
  disc(ctx, x, y, (BUMPER_RADIUS - 0.09) * size, COLOURS.bumper);
  disc(ctx, x, y, 0.12 * size, COLOURS.bumperRim);
}

/** Pairs after the first also have a second ring, so that colour is not the only difference. */
function drawPortal(ctx: CanvasRenderingContext2D, [x, y]: Point, colour: string, pair: number): void {
  disc(ctx, x, y, PORTAL_RADIUS, colour);
  disc(ctx, x, y, PORTAL_RADIUS - 0.12, COLOURS.portalInside);
  for (let ring = 0; ring <= pair % 2; ring++) {
    ctx.beginPath();
    ctx.arc(x, y, 0.22 - ring * 0.12, 0, Math.PI * 2);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 0.06;
    ctx.stroke();
  }
}

/** The platform where it is now, and an outline of the place it goes to next. */
function drawPlatform(ctx: CanvasRenderingContext2D, { ends, shift }: Platform, travel: number): void {
  const at = (part: number): Point[] => ends.map(([x, y]) => [x + shift[0] * part, y + shift[1] * part]);
  const next = at(travel < 0.5 ? 1 : 0);
  ctx.setLineDash([0.02, 0.24]);
  line(ctx, next, COLOURS.platform, 0.05);
  ctx.setLineDash([]);
  line(ctx, at(travel), COLOURS.platform, PLATFORM_RADIUS);
  line(ctx, at(travel), COLOURS.board, 0.03);
}

/** `age` runs from 0 to 1 over the life of the effect. Without motion it only fades. */
function drawEffect(ctx: CanvasRenderingContext2D, { kind, at: [x, y] }: Effect, age: number, still: boolean): void {
  if (age < 0 || age >= 1) return;
  if (kind === 'bump') {
    drawBumper(ctx, [x, y], still ? 1 : 1 + 0.25 * (1 - age));
    return;
  }
  const size = { blast: BLAST_RADIUS, burn: 0.4, warp: PORTAL_RADIUS * 1.3 }[kind];
  // Fast at first, then slowing down.
  const reach = still ? size : size * (1 - (1 - age) ** 3);
  ctx.globalAlpha = 1 - age;
  if (kind === 'blast') disc(ctx, x, y, reach * 0.8, COLOURS.lava);
  ctx.beginPath();
  ctx.arc(x, y, reach, 0, Math.PI * 2);
  ctx.strokeStyle = COLOURS.blast;
  ctx.lineWidth = kind === 'blast' ? 0.18 : 0.08;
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
