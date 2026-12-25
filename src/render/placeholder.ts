import { BOARD } from '../sim/board';
import type { Viewport } from './viewport';

// A still picture standing in for the game. M1 replaces it with the simulation.

type Point = readonly [x: number, y: number];

const COLOURS = {
  board: '#17343d',
  wall: '#2f5a66',
  pin: '#f2b84b',
  cup: '#fff4e0',
  grey: '#8fa3a8',
  balls: ['#ff6b5e', '#57c7e3', '#7ed08a'],
} as const;

const BALL_RADIUS = 0.3;

const WALLS: readonly (readonly Point[])[] = [
  [[1.5, 1], [1.5, 8.2], [3.4, 10.4], [3.4, 11.6]],
  [[7.5, 1], [7.5, 8.2], [5.6, 10.4], [5.6, 11.6]],
];

const PINS: readonly { from: Point; to: Point }[] = [
  { from: [1.7, 4.4], to: [8.2, 4.4] },
  { from: [7.3, 7.8], to: [0.8, 7.8] },
];

const CUP: readonly Point[] = [[3, 12.6], [3.4, 15], [5.6, 15], [6, 12.6]];

function line(ctx: CanvasRenderingContext2D, points: readonly Point[], colour: string, width: number): void {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
}

/** Stacks rows of balls so that the lowest row rests on `floor`. */
function pile(ctx: CanvasRenderingContext2D, floor: number, rows: number, colours: readonly string[]): void {
  const perRow = 9;
  for (let row = 0; row < rows; row++) {
    const offset = row % 2 === 0 ? 0 : BALL_RADIUS;
    const count = row % 2 === 0 ? perRow : perRow - 1;
    for (let i = 0; i < count; i++) {
      const x = BOARD.width / 2 + (i - (perRow - 1) / 2) * BALL_RADIUS * 2 + offset;
      const y = floor - BALL_RADIUS - row * BALL_RADIUS * Math.sqrt(3);
      circle(ctx, x, y, BALL_RADIUS * 0.96);
      ctx.fillStyle = colours[(i * 2 + row) % colours.length] ?? COLOURS.grey;
      ctx.fill();
    }
  }
}

export function drawPlaceholder(ctx: CanvasRenderingContext2D, view: Viewport): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.roundRect(0, 0, BOARD.width, BOARD.height, 0.5);
  ctx.fillStyle = COLOURS.board;
  ctx.fill();

  for (const wall of WALLS) line(ctx, wall, COLOURS.wall, 0.3);
  line(ctx, CUP, COLOURS.cup, 0.25);

  pile(ctx, 4.25, 4, COLOURS.balls);
  pile(ctx, 7.65, 2, [COLOURS.grey]);

  for (const { from, to } of PINS) {
    line(ctx, [from, to], COLOURS.pin, 0.3);
    circle(ctx, to[0], to[1], 0.4);
    ctx.fillStyle = COLOURS.board;
    ctx.fill();
    ctx.lineWidth = 0.2;
    ctx.stroke();
  }
}
