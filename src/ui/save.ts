const KEY = 'pindrop';

export interface Settings {
  readonly sound: boolean;
  readonly vibration: boolean;
  /** Left out until the player chooses. Until then the device decides. */
  readonly lessMotion?: boolean;
}

interface Contents {
  readonly version: 1;
  /** For each finished level, by id, the most balls that ever landed. */
  readonly best: Readonly<Record<string, number>>;
  /** The id of the level that was open last. */
  readonly last?: string;
  readonly settings: Settings;
}

const EMPTY: Contents = { version: 1, best: {}, settings: { sound: true, vibration: true } };

/** What the game remembers on this device: finished levels and settings. */
export class Save {
  readonly #storage: Pick<Storage, 'getItem' | 'setItem'> | undefined;
  #contents: Contents;

  /** Without storage, which some browsers block, everything works until the page is closed. */
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'> | undefined) {
    this.#storage = storage;
    this.#contents = this.#read();
  }

  get settings(): Settings {
    return this.#contents.settings;
  }

  get last(): string | undefined {
    return this.#contents.last;
  }

  /** The most balls that ever landed in a level, or undefined if it was never finished. */
  best(id: string): number | undefined {
    return this.#contents.best[id];
  }

  change(settings: Partial<Settings>): void {
    this.#write({ settings: { ...this.settings, ...settings } });
  }

  opened(id: string): void {
    this.#write({ last: id });
  }

  finished(id: string, balls: number): void {
    // Another tab may have finished levels since this one last looked.
    const { best } = this.#read();
    this.#write({ best: { ...this.#contents.best, ...best, [id]: Math.max(balls, best[id] ?? 0) } });
  }

  /** Forgets finished levels, and keeps the settings. */
  erase(): void {
    this.#write({ best: {}, last: undefined });
  }

  /** Looks again, for when another tab has changed something. */
  refresh(): void {
    this.#contents = this.#read();
  }

  #write(changes: Partial<Contents>): void {
    this.#contents = { ...this.#contents, ...changes };
    try {
      this.#storage?.setItem(KEY, JSON.stringify(this.#contents));
    } catch (error) {
      console.warn('Progress could not be saved', error);
    }
  }

  /** Takes over only what makes sense, so that damaged contents cannot stop the game. */
  #read(): Contents {
    // Nothing is stored, so what is in memory is all there is.
    if (!this.#storage) return this.#contents ?? EMPTY;
    try {
      const raw = JSON.parse(this.#storage.getItem(KEY) ?? '{}') as Record<string, unknown> | null;
      const best = Object.entries(asObject(raw?.best)).filter(
        (entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0,
      );
      const { sound, vibration, lessMotion } = asObject(raw?.settings);
      return {
        version: 1,
        best: Object.fromEntries(best),
        ...(typeof raw?.last === 'string' && { last: raw.last }),
        settings: {
          sound: sound !== false,
          vibration: vibration !== false,
          ...(typeof lessMotion === 'boolean' && { lessMotion }),
        },
      };
    } catch {
      return EMPTY;
    }
  }
}

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** The browser's storage, or undefined where it is blocked. */
export function deviceStorage(): Storage | undefined {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

/** The level to offer: the one that was left unfinished, or else the next that is not done. */
export function nextLevel(save: Save, levels: readonly { readonly id: string }[]): number {
  const isDone = ({ id }: { readonly id: string }): boolean => save.best(id) !== undefined;
  const last = levels.findIndex(({ id }) => id === save.last);
  if (last !== -1 && !isDone(levels[last]!)) return last;
  // Look after the last one played first, so that skipped levels do not pull a player back.
  const later = levels.findIndex((level, i) => i > last && !isDone(level));
  return Math.max(0, later === -1 ? levels.findIndex((level) => !isDone(level)) : later);
}
