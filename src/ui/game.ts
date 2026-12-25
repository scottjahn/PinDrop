import { LEVELS } from '../levels/levels.ts';
import { Round } from '../sim/round.ts';
import { DEFAULT_TUNING } from '../sim/tuning.ts';
import { find, showScreen } from './dom.ts';
import type { Playable, Stage } from './stage.ts';

/** The game itself: one level at a time, with the count, the hint and the result. */
export class Game implements Playable {
  readonly #stage: Stage;
  #level = 0;
  #round!: Round;
  #shownCount = -1;

  readonly #title = find('title', HTMLElement);
  readonly #count = find('count', HTMLElement);
  readonly #countText = find('count-text', HTMLElement);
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
    this.#shownCount = -1;

    showScreen('game');
    // Keeps the place when the page is reloaded.
    history.replaceState(null, '', `#${index + 1}`);
    this.#title.textContent = `Level ${index + 1}`;
    this.#hint.textContent = level.hint ?? '';
    this.#hint.hidden = !level.hint;
    this.#result.hidden = true;
    this.#stage.play(this);
    this.#showCount();
  }

  get sim(): Round['sim'] {
    return this.#round.sim;
  }

  get acceptsPulls(): boolean {
    return this.#round.outcome === 'playing';
  }

  get markedBall(): number {
    return this.#round.greyInCup;
  }

  step(): void {
    this.#round.step();
  }

  pull(pin: number): void {
    this.#round.pull(pin);
  }

  afterFrame(): void {
    this.#showCount();
    if (this.#round.outcome !== 'playing' && this.#result.hidden) this.#showResult();
  }

  #showCount(): void {
    const { inCup, level } = this.#round;
    if (inCup === this.#shownCount) return;
    this.#shownCount = inCup;
    this.#countText.textContent = `${inCup} / ${level.target}`;
    this.#count.setAttribute('aria-label', `${inCup} of ${level.target} balls in the cup`);
    this.#count.classList.toggle('reached', inCup >= level.target);
  }

  #showResult(): void {
    const { outcome, level } = this.#round;
    const last = this.#level === LEVELS.length - 1;
    if (outcome === 'won') {
      this.#resultTitle.textContent = last ? 'You finished them all!' : 'You did it!';
      this.#resultText.textContent = last ? `All ${LEVELS.length} levels are done.` : `Level ${this.#level + 1} is done.`;
      this.#resultButton.textContent = last ? 'Play from the start' : 'Next level';
    } else {
      this.#resultTitle.textContent = 'Not this time';
      this.#resultText.textContent =
        outcome === 'grey'
          ? 'A grey ball got into the cup before it was coloured.'
          : `Not enough balls left to fill the cup to ${level.target}.`;
      this.#resultButton.textContent = 'Try again';
    }
    this.#result.hidden = false;
    this.#resultButton.focus({ preventScroll: true });
  }
}
