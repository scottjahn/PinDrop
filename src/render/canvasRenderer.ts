import { BOARD } from '../sim/board.ts';
import { BOMB_RADIUS, type Layout, type Point, PORTAL_RADIUS } from '../sim/level.ts';
import { type Effect, PIECE, type Simulation, TICKS_PER_SECOND } from '../sim/simulation.ts';
import {
  type BallColour, drawBall, drawBallSign, drawBlast, drawBoard, drawBomb, drawBumper, drawFuse, drawLavaFlow, drawPin,
  drawPinShadow, drawPlatform, drawRipple, drawSwirl, markBall, markChosen, markHint, placePin, portalColour,
} from './art.ts';
import { type Burst, Particles } from './particles.ts';
import type { Highlight, Renderer } from './renderer.ts';
import { fitBoard, type Viewport } from './viewport.ts';

/** The colours of balls that only have one for looks. */
const MIXED = ['red', 'blue', 'green'] as const;
const COLOURS = [...MIXED, 'grey'] as const;

const EFFECT_TICKS = TICKS_PER_SECOND * 0.35;
/** Ticks between the ripples of a portal. */
const WARP_PAUSE = 10;
/** How far a blast shakes the board, in board units. */
const SHAKE = 0.17;

export class CanvasRenderer implements Renderer {
  view: Viewport = fitBoard(1, 1);
  readonly #ctx: CanvasRenderingContext2D;
  /** Everything that never moves, drawn once and copied every frame. */
  readonly #backdrop = document.createElement('canvas');
  #backdropLayout: Layout | undefined;
  #balls = new Map<BallColour, HTMLCanvasElement>();
  /** The parts that turn as a piece rolls. */
  #barSign!: HTMLCanvasElement;
  #fuse!: HTMLCanvasElement;
  #bomb!: HTMLCanvasElement;
  #ballRadius = 0;

  readonly #particles = new Particles();
  #sim: Simulation | undefined;
  #effectsSeen = 0;
  /** The moment being drawn, in ticks. */
  #now = 0;
  #lastBlast = -Infinity;
  /** How far the board is off its place, in pixels. */
  #shake: Point = [0, 0];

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

  burst(kind: Burst, at: Point): void {
    this.#particles.burst(kind, at, this.#now);
  }

  draw(sim: Simulation, blend: number, highlight: Highlight): void {
    const ctx = this.#ctx;
    if (this.#backdropLayout !== sim.layout) this.#drawBackdrop(sim.layout);
    if (this.#ballRadius !== sim.tuning.ballRadius) this.#makePictures(sim.tuning.ballRadius);
    const still = highlight.lessMotion === true;
    this.#now = sim.tick + blend;
    this.#noticeEffects(sim, still);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.drawImage(this.#backdrop, ...this.#shake);

    // Balls and pins that leave the board must not show around it.
    ctx.save();
    this.#useBoardUnits(ctx);
    ctx.beginPath();
    ctx.rect(0, 0, BOARD.width, BOARD.height);
    ctx.clip();
    this.#drawMovingParts(sim, blend, highlight, still);
    this.#drawPieces(sim, blend);
    this.#useBoardUnits(ctx);
    let lastWarp = -Infinity;
    for (const effect of sim.effects) {
      // A stream of balls would otherwise bury a portal under its ripples.
      if (effect.kind === 'warp' && effect.tick - lastWarp < WARP_PAUSE) continue;
      if (effect.kind === 'warp') lastWarp = effect.tick;
      this.#drawEffect(effect, sim.layout, still);
    }
    this.#particles.draw(ctx, this.#now);

    const { chosen = -1, hint = -1, pulse = 1, ball } = highlight;
    for (const [pin, mark] of [[hint, markHint], [chosen, markChosen]] as const) {
      const place = sim.pins[pin]?.pulled === false && placePin(sim.pins[pin], 1, 0);
      if (place) mark(ctx, place, pulse);
    }
    if (ball !== -1) markBall(ctx, [sim.positions[ball * 2]!, sim.positions[ball * 2 + 1]!], sim.tuning.ballRadius);
    ctx.restore();
  }

  #drawMovingParts({ layout, pins, previousShift, shift }: Simulation, blend: number, highlight: Highlight, still: boolean): void {
    const ctx = this.#ctx;
    const time = still ? 0 : this.#now / TICKS_PER_SECOND;
    for (const path of layout.lava ?? []) drawLavaFlow(ctx, path, time * 0.35);
    layout.portals?.forEach((ends, pair) => {
      for (const end of ends) drawSwirl(ctx, end, pair, time * -2.2);
    });
    for (const platform of layout.platforms ?? []) drawPlatform(ctx, platform, mix(previousShift, shift, blend));

    const { stuck, pin: pressed, hint } = highlight;
    const places = pins.map((pin, i) => placePin(pin, blend, stuck?.pin === i ? stuck.offset : 0));
    for (const place of places) if (place) drawPinShadow(ctx, place);
    places.forEach((place, i) => {
      if (place) drawPin(ctx, place, i === pressed || i === stuck?.blocker || i === hint);
    });
  }

  #drawPieces(sim: Simulation, blend: number): void {
    const { positions, previousPositions, pieces, out } = sim;
    const ctx = this.#ctx;
    const { scale, x, y } = this.view;
    const left = x + this.#shake[0];
    const top = y + this.#shake[1];
    const signs: { picture: HTMLCanvasElement; piece: number; x: number; y: number }[] = [];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let piece = 0; piece < out.length; piece++) {
      if (out[piece]) continue;
      const i = piece * 2;
      const atX = left + mix(previousPositions[i]!, positions[i]!, blend) * scale;
      const atY = top + mix(previousPositions[i + 1]!, positions[i + 1]!, blend) * scale;
      const colour = pieces[piece] === PIECE.bomb ? 'bomb' : ballColour(pieces[piece]!, piece);
      const body = colour === 'bomb' ? this.#bomb : this.#balls.get(colour)!;
      ctx.drawImage(body, atX - body.width / 2, atY - body.height / 2);
      // The other signs look the same whichever way they are turned.
      if (colour === 'bomb') signs.push({ picture: this.#fuse, piece, x: atX, y: atY });
      if (colour === 'red') signs.push({ picture: this.#barSign, piece, x: atX, y: atY });
    }
    for (const sign of signs) {
      const angle = sim.angleOf(sign.piece);
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      ctx.setTransform(cos, sin, -sin, cos, sign.x, sign.y);
      ctx.drawImage(sign.picture, -sign.picture.width / 2, -sign.picture.height / 2);
    }
  }

  /** Sends bits flying for whatever has happened since the last frame. */
  #noticeEffects(sim: Simulation, still: boolean): void {
    if (this.#sim !== sim) {
      this.#sim = sim;
      this.#effectsSeen = sim.effects.length;
      this.#lastBlast = -Infinity;
      this.#particles.clear();
    }
    for (; this.#effectsSeen < sim.effects.length; this.#effectsSeen++) {
      const { kind, at, tick } = sim.effects[this.#effectsSeen]!;
      if (kind === 'blast') this.#lastBlast = tick;
      if (kind !== 'bump' && !still) this.#particles.burst(kind, at, tick, colourOf(sim.effects[this.#effectsSeen]!, sim.layout));
    }
    const age = (this.#now - this.#lastBlast) / EFFECT_TICKS;
    const reach = still || age >= 1 ? 0 : SHAKE * this.view.scale * (1 - age) ** 2;
    this.#shake = [Math.sin(this.#now * 1.9) * reach, Math.cos(this.#now * 2.6) * reach];
  }

  /** The part of an effect that is one shape and not many bits. */
  #drawEffect(effect: Effect, layout: Layout, still: boolean): void {
    const { kind, at, tick } = effect;
    const age = (this.#now - tick) / EFFECT_TICKS;
    if (age < 0 || age >= 1) return;
    const ctx = this.#ctx;
    if (kind === 'blast') drawBlast(ctx, at, age, still);
    else if (kind === 'bump') {
      drawBumper(ctx, at, still ? 1 : 1 + 0.22 * (1 - age));
      drawRipple(ctx, at, age, still, 0.95, '#ffd0e6');
    } else drawRipple(ctx, at, age, still, kind === 'warp' ? PORTAL_RADIUS * 1.5 : 0.4, colourOf(effect, layout));
  }

  #drawBackdrop(layout: Layout): void {
    const ctx = context(this.#backdrop);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const { scale, x, y } = this.view;
    ctx.setTransform(scale, 0, 0, scale, x, y);
    drawBoard(ctx, layout);
    this.#backdropLayout = layout;
  }

  /** Copying a picture of a ball is much faster than drawing it each time. */
  #makePictures(radius: number): void {
    // The dot of a blue ball looks the same however it is turned, so it can be part of the picture.
    this.#balls = new Map(
      COLOURS.map((colour) => [
        colour,
        this.#makePicture(radius, (ctx) => {
          drawBall(ctx, radius * 0.97, colour);
          if (colour !== 'red') drawBallSign(ctx, radius * 0.97, colour);
        }),
      ]),
    );
    this.#barSign = this.#makePicture(radius * 0.6, (ctx) => drawBallSign(ctx, radius * 0.97, 'red'));
    this.#bomb = this.#makePicture(BOMB_RADIUS, drawBomb);
    this.#fuse = this.#makePicture(BOMB_RADIUS * 1.5, drawFuse);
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
    ctx.setTransform(scale, 0, 0, scale, x + this.#shake[0], y + this.#shake[1]);
  }
}

function ballColour(piece: number, index: number): BallColour {
  if (piece === PIECE.grey) return 'grey';
  if (piece === PIECE.red) return 'red';
  if (piece === PIECE.blue) return 'blue';
  return MIXED[index % MIXED.length]!;
}

/** Portals have the colour of their pair, and everything else that of fire. */
function colourOf({ kind, at }: Effect, { portals = [] }: Layout): string {
  return kind === 'warp' ? portalColour(portals.findIndex((ends) => ends.includes(at))) : '#ffd35c';
}

function mix(from: number, to: number, blend: number): number {
  return from + (to - from) * blend;
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw the game');
  return ctx;
}
