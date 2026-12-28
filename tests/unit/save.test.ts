import { describe, expect, it } from 'vitest';
import { nextLevel, Save } from '../../src/ui/save.ts';

/** Stands in for the browser's storage. */
function makeStorage(contents?: string) {
  const items = new Map(contents === undefined ? [] : [['pindrop', contents]]);
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

describe('Save', () => {
  it('remembers levels and settings the next time', () => {
    const storage = makeStorage();
    const save = new Save(storage);
    save.finished('one', 20);
    save.opened('two');
    save.change({ lessMotion: true });
    save.change({ sound: false });

    const later = new Save(storage);
    expect(later.best('one')).toBe(20);
    expect(later.best('two')).toBeUndefined();
    expect(later.last).toBe('two');
    expect(later.settings).toEqual({ sound: false, vibration: true, lessMotion: true });
  });

  it('keeps the best result only', () => {
    const save = new Save(makeStorage());
    for (const balls of [20, 25, 22]) save.finished('one', balls);
    expect(save.best('one')).toBe(25);
  });

  it('keeps levels that another tab finished', () => {
    const storage = makeStorage();
    const [one, two] = [new Save(storage), new Save(storage)];
    one.finished('one', 20);
    two.finished('two', 30);
    expect([new Save(storage).best('one'), new Save(storage).best('two')]).toEqual([20, 30]);
  });

  it('erases progress and keeps settings', () => {
    const storage = makeStorage();
    const save = new Save(storage);
    save.finished('one', 20);
    save.opened('one');
    save.change({ vibration: false });
    save.erase();
    const later = new Save(storage);
    expect([later.best('one'), later.last, later.settings.vibration]).toEqual([undefined, undefined, false]);
  });

  it.each(['', 'nonsense', 'null', '[]', '7', '{"best":[1],"settings":4}', '{"best":{"one":"many"},"last":5}'])(
    'starts afresh from damaged contents: %s',
    (contents) => {
      const save = new Save(makeStorage(contents));
      expect(save.best('one')).toBeUndefined();
      expect(save.last).toBeUndefined();
      expect(save.settings).toEqual({ sound: true, vibration: true });
      save.finished('one', 9);
      expect(save.best('one')).toBe(9);
    },
  );

  it('works without storage, or when it is full', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('Full'); } };
    for (const storage of [undefined, full]) {
      const save = new Save(storage);
      save.finished('one', 9);
      save.finished('two', 8);
      expect([save.best('one'), save.best('two')]).toEqual([9, 8]);
    }
  });
});

describe('nextLevel', () => {
  const levels = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  const after = (finished: string, last?: string): number => {
    const save = new Save(undefined);
    for (const id of finished) save.finished(id, 1);
    if (last) save.opened(last);
    return nextLevel(save, levels);
  };

  it.each([
    ['nothing done', '', undefined, 0],
    ['left halfway through one', 'a', 'c', 2],
    ['finished the last one played', 'ab', 'b', 2],
    ['skipped ahead', 'c', 'c', 3],
    ['only an early one is left', 'bcd', 'd', 0],
    ['all done', 'abcd', 'd', 0],
  ])('%s', (_, finished, last, expected) => expect(after(finished, last)).toBe(expected));
});
