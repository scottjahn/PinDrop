import { describe, expect, it } from 'vitest';
import { LEVELS } from '../../src/levels/levels.ts';
import {
  addItem, copyItem, findItem, freeId, mirror, move, newLevel, pointsOf, removeItem, rotate, splitLongest, withPoints,
} from '../../tools/editor/edit.ts';

const level = LEVELS[4]!;

describe('editing a level', () => {
  it('changes a copy and leaves the original alone', () => {
    const before = JSON.stringify(level);
    const pin = { kind: 'pin', index: 1 } as const;
    const changed = withPoints(level, pin, move(pointsOf(level, pin), 0.5, -1));
    expect(changed.pins[1]).toEqual({ tip: [5.6, 7.8], handle: [8.7, 7.8] });
    expect(JSON.stringify(level)).toBe(before);
  });

  it('keeps a pile level, and the right way round when mirrored', () => {
    const pile = { kind: 'pile', index: 0 } as const;
    const [left, right] = pointsOf(level, pile);
    const lowered = withPoints(level, pile, [[left![0], 7], right!]);
    expect(lowered.piles[0]).toMatchObject({ left: left![0], right: right![0], floor: 7 });
    const mirrored = withPoints(level, pile, mirror(pointsOf(level, pile))).piles[0]!;
    expect(mirrored.left).toBeCloseTo(9 - right![0]);
    expect(mirrored.right).toBeCloseTo(9 - left![0]);
  });

  it('turns things around their middle', () => {
    expect(rotate([[2, 5], [6, 5]], 90)).toEqual([[4, 3], [4, 7]]);
    const turned = rotate(rotate([[2, 5], [6, 5]], 30), -30);
    expect(turned[0]![0]).toBeCloseTo(2, 2);
    expect(turned[0]![1]).toBeCloseTo(5, 2);
  });

  it('splits the longest part of a wall', () => {
    expect(splitLongest([[0, 0], [1, 0], [5, 0]])).toEqual([[0, 0], [1, 0], [3, 0], [5, 0]]);
  });

  it('adds, copies and removes', () => {
    const { level: added, item } = addItem(level, 'pin');
    expect(added.pins).toHaveLength(level.pins.length + 1);
    expect(removeItem(added, item)).toEqual(level);
    const copied = copyItem(level, { kind: 'pile', index: 1 }, mirror);
    expect(copied.level.piles.at(-1)).toMatchObject({ count: level.piles[1]!.count, grey: true });
  });

  it('finds the nearest line, then the balls behind it', () => {
    const [pin] = level.pins;
    expect(findItem(level, [pin!.tip[0] + 0.1, 4], 0.3)).toEqual({ kind: 'pin', index: 0 });
    expect(findItem(level, [2.4, 5.6], 0.2)).toEqual({ kind: 'pile', index: 0 });
    expect(findItem(level, [1.5, 14], 0.3)).toBeUndefined();
  });

  it('gives two cups a colour each, and takes them away again', () => {
    const { level: two, item } = addItem(level, 'cup');
    expect(two.cups.map(({ colour }) => colour)).toEqual(['red', 'blue']);
    const one = removeItem(two, item);
    expect(one.cups).toHaveLength(1);
    expect(one.cups[0]!.colour).toBeUndefined();
    expect(removeItem(one, { kind: 'cup', index: 0 })).toBe(one);
  });

  it('adds lava and bombs to a level that has none', () => {
    const lava = addItem(level, 'lava');
    const both = addItem(lava.level, 'bomb').level;
    expect([both.lava?.length, both.bombs?.length]).toEqual([1, 1]);
    expect(findItem(both, both.bombs![0]!, 0.3)).toEqual({ kind: 'bomb', index: 0 });
    expect(removeItem(both, { kind: 'bomb', index: 0 }).bombs).toEqual([]);
  });

  it('adds, finds and moves bumpers, platforms and portals', () => {
    for (const kind of ['bumper', 'platform', 'portal'] as const) {
      const added = addItem(level, kind);
      const points = pointsOf(added.level, added.item);
      expect(findItem(added.level, points[0]!, 0.3)).toEqual(added.item);
      const moved = withPoints(added.level, added.item, move(points, 1, -1));
      expect(pointsOf(moved, added.item)).toEqual(points.map(([x, y]) => [x + 1, y - 1]));
      expect(pointsOf(removeItem(moved, added.item), added.item)).toEqual([]);
    }
  });

  it('keeps how far a platform goes when the whole of it is moved', () => {
    const { level: next, item } = addItem(level, 'platform');
    const { shift } = next.platforms![0]!;
    const moved = withPoints(next, item, move(pointsOf(next, item), 0.7, 0.3));
    expect(moved.platforms![0]!.shift).toEqual(shift);
  });

  it('makes ids that are not taken', () => {
    expect(freeId('  The Bridge! ', LEVELS)).toBe('the-bridge-2');
    expect(newLevel(LEVELS).id).toBe('new-level');
  });
});
