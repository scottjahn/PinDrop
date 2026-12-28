import { GROUP_SIZE, GROUPS, LEVELS } from '../levels/levels.ts';
import { find, isOn, onClick, showScreen } from './dom.ts';
import { moveFocus } from './menuKeys.ts';
import { nextLevel, type Save } from './save.ts';

export type Menu = 'home' | 'levels' | 'settings';

interface MenuOptions {
  readonly save: Save;
  readonly back: () => void;
  /** Runs when a setting has changed. */
  readonly onSettings: () => void;
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** Whether to leave out movement that is only for looks. The device decides until the player does. */
export function wantsLessMotion(save: Save): boolean {
  return save.settings.lessMotion ?? reducedMotion.matches;
}

/** Only phones and tablets can vibrate, though some computers claim to. */
export function canVibrate(): boolean {
  return 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches;
}

/** The screens around the levels: home, the list of levels, and settings. */
export class Menus {
  readonly #options: MenuOptions;
  readonly #play = find('play', HTMLAnchorElement);
  readonly #progress = find('progress', HTMLElement);
  readonly #list = find('level-list', HTMLElement);
  /** The same setting can have a switch in more than one place. */
  readonly #switches = [...document.querySelectorAll<HTMLInputElement>('input[data-setting]')];
  readonly #eraseCheck = find('erase-check', HTMLDialogElement);

  constructor(options: MenuOptions) {
    this.#options = options;
    const { save, back, onSettings } = options;
    document.querySelectorAll('button.back').forEach((button) => button.addEventListener('click', back));

    find('vibration-row', HTMLElement).hidden = !canVibrate();
    for (const input of this.#switches) {
      input.addEventListener('change', () => {
        save.change({ [input.dataset.setting!]: input.checked });
        this.#showSettings();
        onSettings();
      });
    }
    // The pause has one too, and a level can be opened without passing through a menu.
    this.#showSettings();
    reducedMotion.addEventListener('change', () => {
      this.refresh();
      onSettings();
    });

    onClick('erase', () => this.#eraseCheck.showModal());
    onClick('erase-no', () => this.#eraseCheck.close());
    onClick('erase-yes', () => {
      save.erase();
      this.#eraseCheck.close();
      this.refresh();
    });
    addEventListener('keydown', this.#onKey);
  }

  open(menu: Menu): void {
    const first = !document.body.dataset.screen || document.body.dataset.screen === 'loading';
    showScreen(menu);
    this.refresh();
    const next = this.#list.querySelector<HTMLElement>('[aria-current]');
    if (menu === 'levels') next?.scrollIntoView({ block: 'nearest' });
    // Gives the keyboard somewhere to start. Not on arrival, when nobody has pressed anything yet.
    if (first) return;
    if (menu === 'home') this.#play.focus();
    if (menu === 'levels') next?.focus();
    if (menu === 'settings') find('settings', HTMLElement).querySelector<HTMLElement>('.back')?.focus();
  }

  /** Brings everything up to date with what is saved. */
  refresh(): void {
    const { save } = this.#options;
    const next = nextLevel(save, LEVELS);
    const done = LEVELS.filter(({ id }) => save.best(id) !== undefined).length;
    const finished = done === LEVELS.length;

    this.#play.href = `#${next + 1}`;
    this.#play.textContent = finished ? 'Play again' : done === 0 && next === 0 ? 'Play' : `Play level ${next + 1}`;
    this.#progress.textContent = done === 0 ? '' : finished ? `All ${done} levels done` : `${done} of ${LEVELS.length} levels done`;
    this.#showSettings();
    find('erase', HTMLButtonElement).disabled = done === 0;
    this.#list.replaceChildren(...GROUPS.flatMap((name, i) => this.#levelGroup(name, i * GROUP_SIZE, next)));
  }

  #showSettings(): void {
    const { save } = this.#options;
    const values: Record<string, boolean> = { ...save.settings, lessMotion: wantsLessMotion(save) };
    for (const input of this.#switches) input.checked = values[input.dataset.setting!]!;
  }

  /** A heading with how much of the group is done, and its levels. */
  #levelGroup(name: string, first: number, next: number): HTMLElement[] {
    const { save } = this.#options;
    const levels = LEVELS.slice(first, first + GROUP_SIZE);
    const done = levels.filter(({ id }) => save.best(id) !== undefined).length;
    const heading = document.createElement('h2');
    heading.textContent = name;
    if (done > 0) {
      const count = document.createElement('small');
      count.textContent = `${done} of ${levels.length}`;
      heading.append(' ', count);
    }
    const list = document.createElement('ol');
    list.start = first + 1;
    list.append(...levels.map((_, i) => this.#levelTile(first + i, first + i === next)));
    return [heading, list];
  }

  #levelTile(index: number, isNext: boolean): HTMLLIElement {
    const { id, name } = LEVELS[index]!;
    const best = this.#options.save.best(id);
    const link = document.createElement('a');
    link.href = `#${index + 1}`;
    link.title = name;
    link.textContent = String(index + 1);
    link.setAttribute(
      'aria-label',
      `Level ${index + 1}, ${name}${best === undefined ? '' : `, done, best ${best} balls`}`,
    );
    if (isNext) link.setAttribute('aria-current', 'true');
    const score = document.createElement('small');
    if (best !== undefined) {
      link.dataset.done = '';
      score.textContent = `✓ ${best}`;
    }
    link.append(score);
    const item = document.createElement('li');
    item.append(link);
    return item;
  }

  #onKey = (event: KeyboardEvent): void => {
    const dialog = document.querySelector('dialog[open]');
    if (dialog) return moveFocus(event, dialog);
    const menu = (['home', 'levels', 'settings'] as const).find(isOn);
    if (!menu) return;
    if (event.key === 'Escape' && menu !== 'home') this.#options.back();
    else moveFocus(event, find(menu, HTMLElement));
  };
}
