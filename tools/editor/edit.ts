import { BOARD } from '../../src/sim/board.ts';
import { distance, gapToPath } from '../../src/sim/geometry.ts';
import {
  BOMB_RADIUS, BUMPER_RADIUS, type Cup, type Level, layOutPile, type Pile, type Platform, type Point, PORTAL_RADIUS,
} from '../../src/sim/level.ts';
import { DEFAULT_TUNING } from '../../src/sim/tuning.ts';

// Changes to a level, as plain functions. Each returns a new level and leaves the old one alone,
// which is what makes undo simple.

export type Kind = 'wall' | 'lava' | 'pin' | 'pile' | 'bomb' | 'cup' | 'bumper' | 'platform' | 'portal';

export interface Item {
  readonly kind: Kind;
  /** Position in its list. */
  readonly index: number;
}

export function sameItem(a: Item | undefined, b: Item | undefined): boolean {
  return a?.kind === b?.kind && a?.index === b?.index;
}

/**
 * The points that can be dragged. A pile has the two ends of its floor, and a platform its own two
 * ends and the middle of the place it moves to.
 */
export function pointsOf(level: Level, { kind, index }: Item): readonly Point[] {
  if (kind === 'cup') return level.cups[index]?.outline ?? [];
  if (kind === 'wall') return level.walls[index] ?? [];
  if (kind === 'lava') return level.lava?.[index] ?? [];
  if (kind === 'bomb') return level.bombs?.slice(index, index + 1) ?? [];
  if (kind === 'bumper') return level.bumpers?.slice(index, index + 1) ?? [];
  if (kind === 'portal') return level.portals?.[index] ?? [];
  if (kind === 'platform') {
    const platform = level.platforms?.[index];
    if (!platform) return [];
    const [x, y] = middle(platform.ends);
    return [...platform.ends, [tidy(x + platform.shift[0]), tidy(y + platform.shift[1])]];
  }
  if (kind === 'pin') {
    const pin = level.pins[index];
    return pin ? [pin.tip, pin.handle] : [];
  }
  const pile = level.piles[index];
  return pile ? [[pile.left, pile.floor], [pile.right, pile.floor]] : [];
}

export function withPoints(level: Level, item: Item, points: readonly Point[]): Level {
  const { kind, index } = item;
  if (kind === 'cup') return withCup(level, index, { outline: points });
  if (kind === 'wall') return { ...level, walls: level.walls.with(index, points) };
  if (kind === 'lava') return { ...level, lava: level.lava!.with(index, points) };
  if (kind === 'bomb') return { ...level, bombs: level.bombs!.with(index, points[0]!) };
  if (kind === 'bumper') return { ...level, bumpers: level.bumpers!.with(index, points[0]!) };
  const [first, second] = [points[0]!, points[1]!];
  if (kind === 'portal') return { ...level, portals: level.portals!.with(index, [first, second]) };
  if (kind === 'platform') {
    const [x, y] = middle([first, second]);
    const [toX, toY] = points[2]!;
    const platform: Platform = { ends: [first, second], shift: [tidy(toX - x), tidy(toY - y)] };
    return { ...level, platforms: level.platforms!.with(index, platform) };
  }
  if (kind === 'pin') return { ...level, pins: level.pins.with(index, { tip: first, handle: second }) };
  const pile = level.piles[index]!;
  return withPile(level, index, {
    left: Math.min(first[0], second[0]),
    right: Math.max(first[0], second[0]),
    // Dragging either end up or down moves the whole floor.
    floor: first[1] === pile.floor ? second[1] : first[1],
  });
}

export function withPile(level: Level, index: number, changes: Partial<Pile>): Level {
  return { ...level, piles: level.piles.with(index, { ...level.piles[index]!, ...changes }) };
}

export function withCup(level: Level, index: number, changes: Partial<Cup>): Level {
  return { ...level, cups: level.cups.with(index, { ...level.cups[index]!, ...changes }) };
}

/** Adds something of a kind in the middle of the board, and says which item it is. */
export function addItem(level: Level, kind: Kind): { level: Level; item: Item } {
  if (kind === 'cup') {
    // With more than one, each needs a colour, so that a ball belongs in one of them.
    const [first, ...others] = level.cups;
    const outline = first!.outline.map(([x, y]): Point => [tidy(BOARD.width - x), y]);
    const colour = first!.colour === 'blue' ? 'red' : 'blue';
    const own = colour === 'blue' ? 'red' : 'blue';
    const cups = [{ ...first!, colour: own } as const, ...others, { outline, target: first!.target, colour } as const];
    return { level: { ...level, cups }, item: { kind, index: cups.length - 1 } };
  }
  if (kind === 'lava') {
    const lava = [...(level.lava ?? []), [[3.5, 10], [5.5, 10]] as const];
    return { level: { ...level, lava }, item: { kind, index: lava.length - 1 } };
  }
  if (kind === 'bomb') {
    const bombs = [...(level.bombs ?? []), [4.5, 7] as const];
    return { level: { ...level, bombs }, item: { kind, index: bombs.length - 1 } };
  }
  if (kind === 'bumper') {
    const bumpers = [...(level.bumpers ?? []), [4.5, 10] as const];
    return { level: { ...level, bumpers }, item: { kind, index: bumpers.length - 1 } };
  }
  if (kind === 'platform') {
    const platforms = [...(level.platforms ?? []), { ends: [[2.5, 11], [4.5, 11]], shift: [2.5, 0] } as const];
    return { level: { ...level, platforms }, item: { kind, index: platforms.length - 1 } };
  }
  if (kind === 'portal') {
    const portals = [...(level.portals ?? []), [[1.5, 11], [7.5, 11]] as const];
    return { level: { ...level, portals }, item: { kind, index: portals.length - 1 } };
  }
  if (kind === 'wall') {
    const wall: Point[] = [[3.5, 7], [5.5, 8]];
    return { level: { ...level, walls: [...level.walls, wall] }, item: { kind, index: level.walls.length } };
  }
  if (kind === 'pin') {
    const pin = { tip: [3, 8], handle: [6.5, 8] } as const;
    return { level: { ...level, pins: [...level.pins, pin] }, item: { kind, index: level.pins.length } };
  }
  const pile = { left: 3, right: 6, floor: 7, count: 12 };
  return { level: { ...level, piles: [...level.piles, pile] }, item: { kind, index: level.piles.length } };
}

export function removeItem(level: Level, { kind, index }: Item): Level {
  if (kind === 'wall') return { ...level, walls: level.walls.toSpliced(index, 1) };
  if (kind === 'pin') return { ...level, pins: level.pins.toSpliced(index, 1) };
  if (kind === 'pile') return { ...level, piles: level.piles.toSpliced(index, 1) };
  if (kind === 'lava') return { ...level, lava: level.lava?.toSpliced(index, 1) };
  if (kind === 'bomb') return { ...level, bombs: level.bombs?.toSpliced(index, 1) };
  if (kind === 'bumper') return { ...level, bumpers: level.bumpers?.toSpliced(index, 1) };
  if (kind === 'platform') return { ...level, platforms: level.platforms?.toSpliced(index, 1) };
  if (kind === 'portal') return { ...level, portals: level.portals?.toSpliced(index, 1) };
  // A level always has a cup, and one on its own needs no colour.
  if (level.cups.length === 1) return level;
  const cups = level.cups.toSpliced(index, 1);
  return { ...level, cups: cups.length === 1 ? [{ ...cups[0]!, colour: undefined }] : cups };
}

/** Copies an item with its points changed. Cups cannot be copied. */
export function copyItem(
  level: Level,
  item: Item,
  change: (points: readonly Point[]) => readonly Point[],
): { level: Level; item: Item } {
  if (item.kind === 'cup') return { level, item };
  const points = change(pointsOf(level, item));
  const added = addItem(level, item.kind);
  const like =
    item.kind === 'pile' ? withPile(added.level, added.item.index, level.piles[item.index]!) : added.level;
  return { level: withPoints(like, added.item, points), item: added.item };
}

export function move(points: readonly Point[], dx: number, dy: number): Point[] {
  return points.map(([x, y]) => [tidy(x + dx), tidy(y + dy)]);
}

/** Swaps left and right across the middle of the board. */
export function mirror(points: readonly Point[]): Point[] {
  return points.map(([x, y]) => [tidy(BOARD.width - x), y]);
}

/** Turns points clockwise around their middle. */
export function rotate(points: readonly Point[], degrees: number): Point[] {
  const [sin, cos] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const middleX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const middleY = (Math.min(...ys) + Math.max(...ys)) / 2;
  return points.map(([x, y]) => [
    tidy(middleX + (x - middleX) * cos - (y - middleY) * sin),
    tidy(middleY + (x - middleX) * sin + (y - middleY) * cos),
  ]);
}

/** Puts a new point in the middle of the longest stretch of a line. */
export function splitLongest(points: readonly Point[]): Point[] {
  const lengths = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i]![0], y - points[i]![1]));
  const at = lengths.indexOf(Math.max(...lengths));
  const [from, to] = [points[at]!, points[at + 1]!];
  return points.toSpliced(at + 1, 0, [tidy((from[0] + to[0]) / 2), tidy((from[1] + to[1]) / 2)]);
}

function middle([[x1, y1], [x2, y2]]: readonly [Point, Point]): Point {
  return [(x1 + x2) / 2, (y1 + y2) / 2];
}

export function snap(value: number, step: number): number {
  return tidy(Math.round(value / step) * step);
}

/** Drops the noise that decimals pick up in sums, such as 0.30000000000000004. */
function tidy(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** The space a pile's balls take up. */
export function pileBox(pile: Pile): Box {
  const { ballRadius } = DEFAULT_TUNING;
  let top = pile.floor - ballRadius * 2;
  try {
    top = Math.min(...layOutPile(pile, ballRadius).map(([, y]) => y - ballRadius));
  } catch {
    // Too narrow to hold balls, but it must still be possible to grab it and widen it.
  }
  return { left: pile.left, top, right: pile.right, bottom: pile.floor };
}

/** The item at a spot, or the nearest one within `reach`. Lines win over the piles behind them. */
export function findItem(level: Level, [x, y]: Point, reach: number): Item | undefined {
  const lines: Item[] = [
    ...level.pins.map((_, index) => ({ kind: 'pin', index }) as const),
    ...(level.platforms ?? []).map((_, index) => ({ kind: 'platform', index }) as const),
    ...level.walls.map((_, index) => ({ kind: 'wall', index }) as const),
    ...(level.lava ?? []).map((_, index) => ({ kind: 'lava', index }) as const),
    ...level.cups.map((_, index) => ({ kind: 'cup', index }) as const),
  ];
  const touches = (radius: number) => (at: Point) => distance([x, y], at) <= radius;
  const bomb = (level.bombs ?? []).findIndex(touches(BOMB_RADIUS));
  if (bomb !== -1) return { kind: 'bomb', index: bomb };
  const bumper = (level.bumpers ?? []).findIndex(touches(BUMPER_RADIUS));
  if (bumper !== -1) return { kind: 'bumper', index: bumper };
  const portal = (level.portals ?? []).findIndex((ends) => ends.some(touches(PORTAL_RADIUS)));
  if (portal !== -1) return { kind: 'portal', index: portal };
  let nearest: Item | undefined;
  let best = reach;
  for (const item of lines) {
    // The third point of a platform is only where it goes.
    const points = item.kind === 'platform' ? pointsOf(level, item).slice(0, 2) : pointsOf(level, item);
    const gap = gapToPath([x, y], points);
    if (gap < best) {
      best = gap;
      nearest = item;
    }
  }
  if (nearest) return nearest;
  const index = level.piles.findIndex((pile) => {
    const { left, top, right, bottom } = pileBox(pile);
    return x >= left && x <= right && y >= top && y <= bottom;
  });
  return index === -1 ? undefined : { kind: 'pile', index };
}

/** A small level that already works, as a place to start. */
export function newLevel(levels: readonly Level[]): Level {
  return {
    id: freeId('new-level', levels),
    name: 'New level',
    walls: [[[2.6, 1.5], [2.6, 10]], [[6.4, 1.5], [6.4, 10]]],
    cups: [{ outline: [[2.3, 12.4], [2.7, 15.4], [6.3, 15.4], [6.7, 12.4]], target: 28 }],
    pins: [
      { tip: [2.7, 5], handle: [7.6, 5] },
      { tip: [6.3, 9], handle: [1.4, 9] },
    ],
    piles: [
      { left: 2.75, right: 6.25, floor: 4.85, count: 16 },
      { left: 2.75, right: 6.25, floor: 8.85, count: 16, grey: true },
    ],
  };
}

/** An id made from some text that no level uses yet. */
export function freeId(text: string, levels: readonly Level[]): string {
  const base = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'level';
  const taken = new Set(levels.map(({ id }) => id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}
