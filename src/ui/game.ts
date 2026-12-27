import { LEVELS } from '../levels/levels.ts';
import { Round } from '../sim/round.ts';
import { DEFAULT_TUNING } from '../sim/tuning.ts';
import { find, showScreen } from './dom.ts';
import type { Playable, Stage } from './stage.ts';

const REASONS = {
  playing: '',
  grey: 'A grey ball got into the cup before it was coloured.',
  wrong: 'A ball got into the cup of the other colour.',
  short: 'Too few balls are left to fill the cup.',
};

/** The game itself: one level at a time, with the count, the hint and the result. */
export class Game implements Playable {
  readonly #stage: Stage;
  #level = 0;
  #round!: Round;
  #counters: HTMLElement[] = [];

  readonly #title = find('title', HTMLElement);
  readonly #counts = find('counts', HTMLElement);
  readonly #counterTemplate = find('counter', HTMLTemplateElement);
  readonly #hint = find('hint', HTMLElement);
  readonly #result = find('result', HTMLElement);
  readonly #resultTitle = find('result-title', HTMLElement);
  readonly #resultText = find('result-text', HTMLElement);
  readonly #resultButton = find('result-button', HTMLButtonElement);

  constructor(stage: Stage) {
    this.#stage = stage;
    find('restart', HTMLButtonElement).addEventListener('click', () => {
      if (document.body.dataset.screen === 'game') this.open(this.#level);
    });
    this.#resultButton.addEventListener('click', () => {
      this.open(this.#round.outcome === 'won' ? (this.#level + 1) % LEVELS.length : this.#level);
    });
  }

  /** Starts a level from the beginning. The first level is 0. */
  open(index: number): void {
    this.#level = index;
    const level = LEVELS[index]!;
    this.#round = new Round(level, DEFAULT_TUNING);

    showScreen('game');
    // Keeps the place when the page is reloaded.
    history.replaceState(null, '', `#${index + 1}`);
    this.#title.textContent = `Level ${index + 1}`;
    this.#hint.textContent = level.hint ?? '';
    this.#hint.hidden = !level.hint;
    this.#result.hidden = true;
    this.#stage.play(this);
    this.#counters = level.cups.map(({ colour }) => {
      const copy = this.#counterTemplate.content.cloneNode(true) as DocumentFragment;
      const counter = copy.firstElementChild as HTMLElement;
      if (colour) counter.dataset.colour = colour;
      return counter;
    });
    this.#counts.replaceChildren(...this.#counters);
    this.#showCounts();
  }

  get sim(): Round['sim'] {
    return this.#round.sim;
  }

  get acceptsPulls(): boolean {
    return this.#round.outcome === 'playing';
  }

  get markedBall(): number {
    return this.#round.culprit;
  }

  step(): void {
    this.#round.step();
  }

  pull(pin: number): boolean {
    return this.#round.pull(pin);
  }

  afterFrame(): void {
    this.#showCounts();
    if (this.#round.outcome !== 'playing' && this.#result.hidden) this.#showResult();
  }

  #showCounts(): void {
    const { inCups, level } = this.#round;
    level.cups.forEach(({ target, colour }, i) => {
      const counter = this.#counters[i]!;
      const text = counter.querySelector('span')!;
      const count = `${inCups[i]} / ${target}`;
      if (text.textContent === count) return;
      text.textContent = count;
      counter.setAttribute('aria-label', `${inCups[i]} of ${target} balls in the ${colour ? `${colour} ` : ''}cup`);
      counter.classList.toggle('reached', inCups[i]! >= target);
    });
  }

  #showResult(): void {
    const { outcome } = this.#round;
    const last = this.#level === LEVELS.length - 1;
    if (outcome === 'won') {
      this.#resultTitle.textContent = last ? 'You finished them all!' : 'You did it!';
      this.#resultText.textContent = last ? `All ${LEVELS.length} levels are done.` : `Level ${this.#level + 1} is done.`;
      this.#resultButton.textContent = last ? 'Play from the start' : 'Next level';
    } else {
      this.#resultTitle.textContent = 'Not this time';
      this.#resultText.textContent = REASONS[outcome];
      this.#resultButton.textContent = 'Try again';
    }
    this.#result.hidden = false;
    this.#resultButton.focus({ preventScroll: true });
  }
}
