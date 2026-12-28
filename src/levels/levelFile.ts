import type { Colour, Cup, Level, Pile, PinSpec, Platform, Point } from '../sim/level.ts';

/** Collects what is wrong with a file, so that everything can be fixed in one go. */
class Reader {
  readonly problems: string[] = [];

  fail(where: string, problem: string): undefined {
    this.problems.push(`${where} ${problem}`);
    return undefined;
  }

  /** Checks for an object, and for fields that do not belong, which are usually typos. */
  object(value: unknown, where: string, fields: readonly string[]): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      this.fail(where, 'must be an object');
      return {};
    }
    for (const key of Object.keys(value)) {
      if (!fields.includes(key)) this.fail(where, `has an unknown field "${key}"`);
    }
    return value as Record<string, unknown>;
  }

  list<T>(value: unknown, where: string, atLeast: number, read: (item: unknown, where: string) => T): T[] {
    if (!Array.isArray(value)) {
      this.fail(where, 'must be a list');
      return [];
    }
    if (value.length < atLeast) this.fail(where, `must have at least ${atLeast}`);
    return value.map((item, i) => read(item, `${where}[${i}]`));
  }

  number(value: unknown, where: string): number {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    this.fail(where, 'must be a number');
    return 0;
  }

  /** A whole number above zero. */
  count(value: unknown, where: string): number {
    if (Number.isInteger(value) && (value as number) > 0) return value as number;
    this.fail(where, 'must be a whole number above 0');
    return 1;
  }

  text(value: unknown, where: string): string {
    if (typeof value === 'string' && value.trim() !== '') return value;
    this.fail(where, 'must be some text');
    return '';
  }

  /** Reads a field that may be left out. */
  optional<T>(value: unknown, read: (value: unknown) => T): T | undefined {
    return value === undefined ? undefined : read(value);
  }

  flag(value: unknown, where: string): boolean {
    if (typeof value !== 'boolean') this.fail(where, 'must be true or false');
    return value === true;
  }

  point = (value: unknown, where: string): Point => {
    const isPoint = Array.isArray(value) && value.length === 2 && value.every((n) => Number.isFinite(n));
    if (!isPoint) this.fail(where, 'must be a point, such as [4.5, 8]');
    return isPoint ? [value[0] as number, value[1] as number] : [0, 0];
  };

  line = (value: unknown, where: string): Point[] => this.list(value, where, 2, this.point);

  pair = (value: unknown, where: string): readonly [Point, Point] => {
    const points = this.list(value, where, 2, this.point);
    if (points.length > 2) this.fail(where, 'must have only 2');
    return [points[0] ?? [0, 0], points[1] ?? [0, 0]];
  };

  platform = (value: unknown, where: string): Platform => {
    const { ends, shift } = this.object(value, where, ['ends', 'shift']);
    return { ends: this.pair(ends, `${where}.ends`), shift: this.point(shift, `${where}.shift`) };
  };

  pin = (value: unknown, where: string): PinSpec => {
    const { tip, handle } = this.object(value, where, ['tip', 'handle']);
    return { tip: this.point(tip, `${where}.tip`), handle: this.point(handle, `${where}.handle`) };
  };

  colour = (value: unknown, where: string): Colour => {
    if (value === 'red' || value === 'blue') return value;
    this.fail(where, 'must be "red" or "blue"');
    return 'red';
  };

  cup = (value: unknown, where: string): Cup => {
    const { outline, target, colour } = this.object(value, where, ['outline', 'target', 'colour']);
    const wanted = this.optional(colour, (name) => this.colour(name, `${where}.colour`));
    return {
      outline: this.list(outline, `${where}.outline`, 3, this.point),
      target: this.count(target, `${where}.target`),
      ...(wanted && { colour: wanted }),
    };
  };

  pile = (value: unknown, where: string): Pile => {
    const { left, right, floor, count, grey, colour } = this.object(value, where, [
      'left', 'right', 'floor', 'count', 'grey', 'colour',
    ]);
    const isGrey = this.optional(grey, (flag) => this.flag(flag, `${where}.grey`));
    const own = this.optional(colour, (name) => this.colour(name, `${where}.colour`));
    if (isGrey && own) this.fail(where, 'cannot be grey and have a colour');
    return {
      left: this.number(left, `${where}.left`),
      right: this.number(right, `${where}.right`),
      floor: this.number(floor, `${where}.floor`),
      count: this.count(count, `${where}.count`),
      ...(isGrey && { grey: true }),
      ...(own && { colour: own }),
    };
  };

  level = (value: unknown, position: string): Level => {
    // Names are easier to find in the file than positions.
    const name = (value as { name?: unknown } | null)?.name;
    const where = typeof name === 'string' && name ? `Level "${name}":` : `${position}:`;
    const raw = this.object(value, where, [
      'id', 'name', 'hint', 'cannotLose', 'walls', 'lava', 'cups', 'pins', 'piles', 'bombs', 'bumpers',
      'platforms', 'portals',
    ]);
    const id = this.text(raw.id, `${where} id`);
    if (id && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) {
      this.fail(`${where} id`, 'may only have small letters, digits and single dashes');
    }
    const hint = this.optional(raw.hint, (text) => this.text(text, `${where} hint`));
    const lava = this.optional(raw.lava, (lines) => this.list(lines, `${where} lava`, 0, this.line));
    const bombs = this.optional(raw.bombs, (points) => this.list(points, `${where} bombs`, 0, this.point));
    const bumpers = this.optional(raw.bumpers, (points) => this.list(points, `${where} bumpers`, 0, this.point));
    const platforms = this.optional(raw.platforms, (all) => this.list(all, `${where} platforms`, 0, this.platform));
    const portals = this.optional(raw.portals, (pairs) => this.list(pairs, `${where} portals`, 0, this.pair));
    const cannotLose = this.optional(raw.cannotLose, (flag) => this.flag(flag, `${where} cannotLose`));
    return {
      id,
      name: this.text(raw.name, `${where} name`),
      ...(hint && { hint }),
      ...(cannotLose && { cannotLose: true }),
      walls: this.list(raw.walls, `${where} walls`, 0, this.line),
      ...(lava?.length && { lava }),
      cups: this.list(raw.cups, `${where} cups`, 1, this.cup),
      pins: this.list(raw.pins, `${where} pins`, 1, this.pin),
      piles: this.list(raw.piles, `${where} piles`, 1, this.pile),
      ...(bombs?.length && { bombs }),
      ...(bumpers?.length && { bumpers }),
      ...(platforms?.length && { platforms }),
      ...(portals?.length && { portals }),
    };
  };
}

/** Reads the contents of levels.json. Throws one error that lists everything wrong with it. */
export function readLevels(text: string): Level[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`The level file is not valid JSON: ${(error as Error).message}`, { cause: error });
  }
  const reader = new Reader();
  const levels = reader.list(reader.object(data, 'The file', ['levels']).levels, 'levels', 1, reader.level);
  const ids = new Set<string>();
  for (const { id, name } of levels) {
    if (ids.has(id)) reader.fail(`Level "${name}": id`, `"${id}" is already used by another level`);
    ids.add(id);
  }
  if (reader.problems.length > 0) throw new Error(reader.problems.join('\n'));
  return levels;
}

/** Writes levels so that a change to one shows up as a small, readable difference. */
export function writeLevels(levels: readonly Level[]): string {
  return `{\n  "levels": [\n${levels.map(writeLevel).join(',\n')}\n  ]\n}\n`;
}

function writeLevel(level: Level): string {
  const { id, name, hint, cannotLose, walls, lava, cups, pins, piles, bombs, bumpers, platforms, portals } = level;
  return [
    '    {',
    [
      field('id', id),
      field('name', name),
      ...(hint ? [field('hint', hint)] : []),
      ...(cannotLose ? [field('cannotLose', true)] : []),
      list('walls', walls),
      ...(lava?.length ? [list('lava', lava)] : []),
      list('cups', cups),
      list('pins', pins),
      list('piles', piles),
      ...(bombs?.length ? [field('bombs', bombs)] : []),
      ...(bumpers?.length ? [field('bumpers', bumpers)] : []),
      ...(platforms?.length ? [list('platforms', platforms)] : []),
      ...(portals?.length ? [list('portals', portals)] : []),
    ].join(',\n'),
    '    }',
  ].join('\n');
}

function field(key: string, value: unknown): string {
  return `      "${key}": ${inline(value)}`;
}

/** A field with each item on a line of its own. */
function list(key: string, items: readonly unknown[]): string {
  if (items.length === 0) return field(key, items);
  return `      "${key}": [\n${items.map((item) => `        ${inline(item)}`).join(',\n')}\n      ]`;
}

/** Like JSON.stringify on one line, with spaces, and numbers cut to a thousandth. */
function inline(value: unknown): string {
  if (typeof value === 'number') return String(Math.round(value * 1000) / 1000);
  if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`;
  if (typeof value === 'object' && value !== null) {
    const fields = Object.entries(value).filter(([, item]) => item !== undefined);
    return `{ ${fields.map(([key, item]) => `"${key}": ${inline(item)}`).join(', ')} }`;
  }
  return JSON.stringify(value);
}
