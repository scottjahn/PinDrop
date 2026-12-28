import { BOARD } from '../sim/board.ts';
import {
  BLAST_RADIUS, BOMB_RADIUS, BUMPER_RADIUS, CUP_RADIUS, LAVA_RADIUS, type Layout, PIN_RADIUS, type Platform,
  PLATFORM_RADIUS, type Point, PORTAL_RADIUS, RING_RADIUS, WALL_RADIUS,
} from '../sim/level.ts';
import type { Pin } from '../sim/simulation.ts';

// How everything on the board looks: toys on a peg board, lit from the top left. All sizes are in
// board units.

type Ctx = CanvasRenderingContext2D;

interface Paint {
  readonly base: string;
  /** Where the light falls on it. */
  readonly light: string;
}

const PAINTS = {
  wall: { base: '#3c6b78', light: '#6097a5' },
  pin: { base: '#f2b84b', light: '#ffe2a0' },
  litPin: { base: '#ffd37a', light: '#fff1cc' },
  cup: { base: '#f0dfc3', light: '#fffaf0' },
  red: { base: '#f4645a', light: '#ffaea6' },
  blue: { base: '#4fbfdc', light: '#b0ecfb' },
  platform: { base: '#8fb8c2', light: '#d3e9ee' },
  bumper: { base: '#f07ab6', light: '#ffd0e6' },
} as const satisfies Record<string, Paint>;

export type BallColour = 'red' | 'blue' | 'green' | 'grey';

/** From the lit side to the far one. */
const BALLS: Readonly<Record<BallColour, readonly [string, string, string]>> = {
  red: ['#ffab9e', '#ff6b5e', '#cf3f3a'],
  blue: ['#b4effc', '#57c7e3', '#2a8cab'],
  green: ['#c0f0c4', '#7ed08a', '#459a58'],
  grey: ['#c3d2d6', '#8fa3a8', '#5d7177'],
};

const SHADOW = '#00000040';
const SHADOW_AT: Point = [0.07, 0.13];
const BOARD_LIGHT = '#1e434e';
const BOARD_DARK = '#132f38';
const HOLE = '#0b1a1f';
const MARK = '#ffffff';
const BRASS_EDGE = '#b9822a';
const LAVA = '#ff7a1a';
const EMBER = '#ffd35c';
const BOMB = '#0a1115';
const BOMB_RIM = '#e8504a';
/** Signs on the balls, for telling them apart without their colours. */
const SIGNS = { red: '#7d1f18', blue: '#0f4a5c' };

/** One for each pair of portals, and then from the start again. */
const PORTALS = ['#b896ff', '#5fe0c0'] as const;

export function portalColour(pair: number): string {
  return PORTALS[pair % PORTALS.length]!;
}

// --- Things that stay where they are --------------------------------------------------------------

export function drawBoard(ctx: Ctx, layout: Layout): void {
  ctx.beginPath();
  ctx.roundRect(0, 0, BOARD.width, BOARD.height, 0.5);
  const fall = ctx.createLinearGradient(0, 0, 0, BOARD.height);
  fall.addColorStop(0, BOARD_LIGHT);
  fall.addColorStop(1, BOARD_DARK);
  ctx.fillStyle = fall;
  ctx.fill();
  // Walls may run on past the edge of the board.
  ctx.save();
  ctx.clip();
  for (let x = 0.5; x < BOARD.width; x++) {
    for (let y = 0.5; y < BOARD.height; y++) {
      disc(ctx, x, y + 0.02, 0.065, '#ffffff12');
      disc(ctx, x, y, 0.06, '#0b1a1f73');
    }
  }

  const { walls, cups, lava = [], portals = [], bumpers = [] } = layout;
  // All shadows first, so that none falls on something solid.
  ctx.save();
  ctx.translate(...SHADOW_AT);
  for (const wall of walls) line(ctx, wall, SHADOW, WALL_RADIUS);
  for (const { outline } of cups) line(ctx, outline, SHADOW, CUP_RADIUS);
  for (const at of bumpers) disc(ctx, ...at, BUMPER_RADIUS, SHADOW);
  ctx.restore();

  for (const wall of walls) solidLine(ctx, wall, PAINTS.wall, WALL_RADIUS);
  for (const path of lava) {
    for (const [reach, strength] of [[2.6, '14'], [1.9, '26'], [1.4, '40']] as const) {
      line(ctx, path, LAVA + strength, LAVA_RADIUS * reach);
    }
    line(ctx, path, '#d9480f', LAVA_RADIUS);
    line(ctx, path, LAVA, LAVA_RADIUS * 0.72);
  }
  portals.forEach((ends, pair) => {
    for (const end of ends) drawPortal(ctx, end, portalColour(pair));
  });
  for (const at of bumpers) drawBumper(ctx, at, 1);
  for (const { outline, colour } of cups) {
    const paint = PAINTS[colour ?? 'cup'];
    fillCup(ctx, outline, paint.base);
    solidLine(ctx, outline, paint, CUP_RADIUS);
    if (colour) drawCupSign(ctx, outline, colour);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(0.03, 0.03, BOARD.width - 0.06, BOARD.height - 0.06, 0.47);
  ctx.strokeStyle = '#ffffff17';
  ctx.lineWidth = 0.06;
  ctx.stroke();
}

/** Tinted glass, so that it is clear where the inside is. */
function fillCup(ctx: Ctx, outline: readonly Point[], colour: string): void {
  ctx.beginPath();
  for (const point of outline) ctx.lineTo(...point);
  ctx.globalAlpha = 0.1;
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** A ball on the bottom of a cup, to show which ones it takes. */
function drawCupSign(ctx: Ctx, outline: readonly Point[], colour: 'red' | 'blue'): void {
  const xs = outline.map(([x]) => x);
  ctx.save();
  ctx.translate((Math.min(...xs) + Math.max(...xs)) / 2, Math.max(...outline.map(([, y]) => y)));
  disc(ctx, 0, 0, 0.42, BOARD_DARK);
  drawBall(ctx, 0.32, colour);
  drawBallSign(ctx, 0.32, colour);
  ctx.restore();
}

export function drawBumper(ctx: Ctx, [x, y]: Point, size: number): void {
  const { base, light } = PAINTS.bumper;
  disc(ctx, x, y, BUMPER_RADIUS * size, light);
  disc(ctx, x, y, (BUMPER_RADIUS - 0.08) * size, base);
  disc(ctx, x, y, 0.17 * size, '#c94f8f');
  disc(ctx, x - 0.02 * size, y - 0.03 * size, 0.13 * size, light);
}

function drawPortal(ctx: Ctx, [x, y]: Point, colour: string): void {
  disc(ctx, x, y, PORTAL_RADIUS + 0.1, `${colour}26`);
  disc(ctx, x, y, PORTAL_RADIUS, colour);
  disc(ctx, x, y, PORTAL_RADIUS - 0.1, HOLE);
}

// --- Things that move -------------------------------------------------------------------------------

/** The swirl inside a portal. Every second pair has three arms and not two, so colour is not needed. */
export function drawSwirl(ctx: Ctx, [x, y]: Point, pair: number, turn: number): void {
  const arms = 2 + (pair % 2);
  ctx.strokeStyle = portalColour(pair);
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.07;
  for (let arm = 0; arm < arms; arm++) {
    const from = turn + (arm / arms) * Math.PI * 2;
    ctx.beginPath();
    for (let step = 0; step <= 6; step++) {
      const angle = from + step * 0.3;
      const reach = 0.06 + step * 0.042;
      ctx.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
    }
    ctx.stroke();
  }
}

/** Brighter streaks that creep along the lava. */
export function drawLavaFlow(ctx: Ctx, path: readonly Point[], travel: number): void {
  ctx.setLineDash([0.35, 0.55, 0.12, 0.45]);
  ctx.lineDashOffset = -travel;
  line(ctx, path, EMBER, LAVA_RADIUS * 0.28);
  ctx.setLineDash([]);
}

/** The platform where it is now, and an outline of the place it goes to next. */
export function drawPlatform(ctx: Ctx, { ends, shift }: Platform, travel: number): void {
  const at = (part: number): Point[] => ends.map(([x, y]) => [x + shift[0] * part, y + shift[1] * part]);
  const now = at(travel);
  const { base } = PAINTS.platform;
  ctx.setLineDash([0.02, 0.24]);
  line(ctx, at(travel < 0.5 ? 1 : 0), base, 0.05);
  ctx.setLineDash([]);
  dropShadow(ctx, () => line(ctx, now, SHADOW, PLATFORM_RADIUS));
  solidLine(ctx, now, PAINTS.platform, PLATFORM_RADIUS);
  for (const [x, y] of now) disc(ctx, x, y, 0.05, BOARD_DARK);
}

/** Where a pin is drawn: `offset` is how far a stuck one has been tugged. */
interface PinPlace {
  readonly tip: Point;
  readonly neck: Point;
  readonly handle: Point;
  readonly alpha: number;
}

/** Undefined once the pin is gone. */
export function placePin(pin: Pin, blend: number, offset: number): PinPlace | undefined {
  const travel = pin.previousTravel + (pin.travel - pin.previousTravel) * blend;
  const progress = travel / pin.length;
  if (progress >= 1) return undefined;
  const [x, y] = pin.direction;
  const along = (point: Point, extra = 0): Point => [
    point[0] + x * (travel + offset + extra),
    point[1] + y * (travel + offset + extra),
  ];
  return {
    tip: along(pin.tip),
    // Its round end stays under the ring, and out of the hole.
    neck: along(pin.handle, 0.02 - RING_RADIUS),
    handle: along(pin.handle),
    // Fades over the last part of the slide instead of vanishing.
    alpha: Math.min(1, (1 - progress) / 0.3),
  };
}

export function drawPinShadow(ctx: Ctx, { tip, neck, handle, alpha }: PinPlace): void {
  ctx.globalAlpha = alpha;
  dropShadow(ctx, () => {
    line(ctx, [tip, neck], SHADOW, PIN_RADIUS);
    circle(ctx, handle, RING_RADIUS - 0.1, SHADOW, 0.2);
  });
  ctx.globalAlpha = 1;
}

export function drawPin(ctx: Ctx, { tip, neck, handle, alpha }: PinPlace, lit: boolean): void {
  const paint = PAINTS[lit ? 'litPin' : 'pin'];
  ctx.globalAlpha = alpha;
  disc(ctx, ...handle, RING_RADIUS - 0.15, '#0b1a1f99');
  solidLine(ctx, [tip, neck], paint, PIN_RADIUS);
  circle(ctx, handle, RING_RADIUS - 0.1, paint.base, 0.2);
  circle(ctx, handle, RING_RADIUS - 0.2, BRASS_EDGE, 0.03);
  ctx.beginPath();
  ctx.arc(...handle, RING_RADIUS - 0.08, Math.PI * 1.02, Math.PI * 1.4);
  ctx.strokeStyle = paint.light;
  ctx.lineWidth = 0.06;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

// Both marks stay within the ring, because a pin can be right at the edge of the board.

/** Fills the ring of a suggested pin with a spot that grows and shrinks. */
export function markHint(ctx: Ctx, { handle }: PinPlace, pulse: number): void {
  disc(ctx, ...handle, 0.13 + 0.15 * pulse, PAINTS.cup.light);
}

/** Outlines the pin that the keyboard has chosen. */
export function markChosen(ctx: Ctx, { handle, tip, neck }: PinPlace): void {
  circle(ctx, handle, RING_RADIUS - 0.03, MARK, 0.1);
  line(ctx, [tip, neck], MARK, 0.04);
}

export function markBall(ctx: Ctx, at: Point, radius: number): void {
  circle(ctx, at, radius + 0.12, MARK, 0.1);
}

/** A glass marble around the origin. Its sign is apart, because it turns and the light does not. */
export function drawBall(ctx: Ctx, radius: number, colour: BallColour): void {
  const [light, base, dark] = BALLS[colour];
  const shade = ctx.createRadialGradient(-radius * 0.35, -radius * 0.4, radius * 0.1, -radius * 0.12, -radius * 0.15, radius * 1.12);
  shade.addColorStop(0, light);
  shade.addColorStop(0.45, base);
  shade.addColorStop(1, dark);
  disc(ctx, 0, 0, radius, shade);
  // Hollow until it gets a colour.
  if (colour === 'grey') disc(ctx, 0, 0, radius * 0.62, BOARD_DARK);
  ctx.beginPath();
  ctx.ellipse(-radius * 0.42, -radius * 0.5, radius * 0.27, radius * 0.15, -Math.PI / 4, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffffd9';
  ctx.fill();
}

/** Red balls have a bar and blue ones a dot, so that nobody needs to tell the colours apart. */
export function drawBallSign(ctx: Ctx, radius: number, colour: BallColour): void {
  if (colour === 'red') line(ctx, [[0, -radius * 0.42], [0, radius * 0.42]], SIGNS.red, radius * 0.15);
  if (colour === 'blue') disc(ctx, 0, 0, radius * 0.34, SIGNS.blue);
}

/** Around the origin, like the balls, and also without the part that turns. */
export function drawBomb(ctx: Ctx): void {
  disc(ctx, 0, 0, BOMB_RADIUS, BOMB_RIM);
  disc(ctx, 0, 0, BOMB_RADIUS - 0.07, BOMB);
  ctx.beginPath();
  ctx.arc(0, 0, BOMB_RADIUS - 0.14, Math.PI * 1.05, Math.PI * 1.45);
  ctx.strokeStyle = '#8fa3a8';
  ctx.lineWidth = 0.05;
  ctx.lineCap = 'round';
  ctx.stroke();
}

export function drawFuse(ctx: Ctx): void {
  line(ctx, [[0.14, -0.26], [0.27, -0.42]], PAINTS.cup.base, 0.045);
  disc(ctx, 0.29, -0.44, 0.09, LAVA);
  disc(ctx, 0.29, -0.44, 0.05, EMBER);
}

// --- Things that happen -----------------------------------------------------------------------------

/** `age` runs from 0 to 1. Without motion it only fades. */
export function drawBlast(ctx: Ctx, [x, y]: Point, age: number, still: boolean): void {
  const reach = still ? BLAST_RADIUS : BLAST_RADIUS * slowing(age);
  ctx.globalAlpha = 1 - age;
  disc(ctx, x, y, reach * 0.85, LAVA);
  disc(ctx, x, y, reach * 0.55, EMBER);
  if (!still) {
    ctx.globalAlpha = Math.max(0, 1 - age * 3);
    disc(ctx, x, y, BLAST_RADIUS * 0.7, '#fff8e6');
    ctx.globalAlpha = 1 - age;
  }
  circle(ctx, [x, y], reach, EMBER, 0.2 * (1 - age) + 0.04);
  ctx.globalAlpha = 1;
}

/** A ring that spreads and fades. */
export function drawRipple(ctx: Ctx, at: Point, age: number, still: boolean, size: number, colour: string): void {
  ctx.globalAlpha = 1 - age;
  circle(ctx, at, still ? size : size * slowing(age), colour, 0.08);
  ctx.globalAlpha = 1;
}

/** Fast at first, then slower. */
function slowing(age: number): number {
  return 1 - (1 - age) ** 3;
}

// --- Shapes -----------------------------------------------------------------------------------------

function solidLine(ctx: Ctx, points: readonly Point[], { base, light }: Paint, radius: number): void {
  line(ctx, points, base, radius);
  ctx.save();
  ctx.translate(-radius * 0.28, -radius * 0.4);
  line(ctx, points, light, radius * 0.24);
  ctx.restore();
}

function dropShadow(ctx: Ctx, draw: () => void): void {
  ctx.save();
  ctx.translate(...SHADOW_AT);
  draw();
  ctx.restore();
}

export function line(ctx: Ctx, points: readonly Point[], colour: string, radius: number): void {
  ctx.beginPath();
  for (const point of points) ctx.lineTo(...point);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = colour;
  ctx.lineWidth = radius * 2;
  ctx.stroke();
}

function circle(ctx: Ctx, at: Point, radius: number, colour: string, width: number): void {
  ctx.beginPath();
  ctx.arc(...at, Math.max(0, radius), 0, Math.PI * 2);
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

export function disc(ctx: Ctx, x: number, y: number, radius: number, colour: string | CanvasGradient): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, radius), 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
}
