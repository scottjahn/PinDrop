import type { Viewport } from '../../src/render/viewport.ts';
import { BOARD } from '../../src/sim/board.ts';
import { BLAST_RADIUS, type Level, type Point } from '../../src/sim/level.ts';
import { type Item, pileBox, pointsOf } from './edit.ts';

/** Draws what only the editor needs on top of the board: grid, pin numbers and the selection. */
export function drawOverlay(canvas: HTMLCanvasElement, view: Viewport, level: Level, selected: Item | undefined): void {
  const width = Math.round(canvas.clientWidth * devicePixelRatio);
  const height = Math.round(canvas.clientHeight * devicePixelRatio);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
  /** One CSS pixel, in board units. */
  const pixel = devicePixelRatio / view.scale;

  ctx.lineWidth = pixel;
  ctx.strokeStyle = '#ffffff14';
  ctx.beginPath();
  for (let x = 1; x < BOARD.width; x++) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, BOARD.height);
  }
  for (let y = 1; y < BOARD.height; y++) {
    ctx.moveTo(0, y);
    ctx.lineTo(BOARD.width, y);
  }
  ctx.stroke();

  ctx.font = '700 0.4px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff4e0';
  level.pins.forEach(({ handle }, i) => ctx.fillText(String(i + 1), handle[0], handle[1] + 0.02));

  if (!selected) return;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = pixel * 2;
  if (selected.kind === 'pile') {
    const { left, top, right, bottom } = pileBox(level.piles[selected.index]!);
    ctx.strokeRect(left, top, right - left, bottom - top);
  } else if (selected.kind === 'bomb') {
    // How far its blast reaches.
    const [x, y] = level.bombs![selected.index]!;
    ctx.beginPath();
    ctx.arc(x, y, BLAST_RADIUS, 0, Math.PI * 2);
    ctx.stroke();
  } else if (selected.kind === 'platform') {
    const [from, to, goal] = pointsOf(level, selected) as [Point, Point, Point];
    trace(ctx, [from, to]);
    trace(ctx, [[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], goal]);
  } else {
    trace(ctx, pointsOf(level, selected));
  }
  for (const [x, y] of pointsOf(level, selected)) {
    ctx.beginPath();
    ctx.arc(x, y, pixel * 7, 0, Math.PI * 2);
    ctx.fillStyle = '#10242b';
    ctx.fill();
    ctx.stroke();
  }
}

function trace(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.stroke();
}
