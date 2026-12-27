import type { Point } from './level.ts';

// Only sums, products and square roots, which are exact on every device. Math.hypot is not.

export function distance([x1, y1]: Point, [x2, y2]: Point): number {
  const x = x2 - x1;
  const y = y2 - y1;
  return Math.sqrt(x * x + y * y);
}

/** From a spot to the nearest part of the straight line between two points. */
export function gapToLine(spot: Point, from: Point, to: Point): number {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = dx * dx + dy * dy;
  const along = length === 0 ? 0 : ((spot[0] - from[0]) * dx + (spot[1] - from[1]) * dy) / length;
  const nearest = Math.max(0, Math.min(1, along));
  return distance(spot, [from[0] + dx * nearest, from[1] + dy * nearest]);
}

/** From a spot to the nearest part of a line with any number of points. */
export function gapToPath(spot: Point, path: readonly Point[]): number {
  let nearest = Infinity;
  for (let i = 1; i < path.length; i++) nearest = Math.min(nearest, gapToLine(spot, path[i - 1]!, path[i]!));
  return nearest;
}

/** Between the nearest parts of two straight lines. */
export function gapBetweenLines(a: Point, b: Point, c: Point, d: Point): number {
  if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return 0;
  return Math.min(gapToLine(a, c, d), gapToLine(b, c, d), gapToLine(c, a, b), gapToLine(d, a, b));
}

/** Above zero on one side of a line, and below zero on the other. */
function side(from: Point, to: Point, spot: Point): number {
  return (to[0] - from[0]) * (spot[1] - from[1]) - (to[1] - from[1]) * (spot[0] - from[0]);
}
