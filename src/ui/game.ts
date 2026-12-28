import { LEVELS } from '../levels/levels.ts';
import type { Point } from '../sim/level.ts';
import { Round } from '../sim/round.ts';
import { DEFAULT_TUNING } from '../sim/tuning.ts';
import { find, isOn, onClick, showScreen } from './dom.ts';
import type { Feedback } from './feedback.ts';
import { findHint } from './hint.ts';
import type { Save } from './save.ts';
import type { Playable, Stage } from './stage.ts';

const REASONS = {
  playing: '',
  grey: 'A grey ball got into the cup before it was coloured.',
  wrong: 'A ball got into the cup of the other colour.',
  short: 'Too few balls are left to fill the cup.',
};

/** The same signs as on the balls that belong in the cup. */
const CUP_MARKS = { red: 'M12 9v7', blue: 'M12 12.5h.01' };

interface GameOptions {
  readonly stage: Stage;
  readonly save: Save;
  readonly feedback: Feedback;
  /** Leaves this level for another screen, so that going back does not return to it. */
  readonly leaveFor: (address: string) => void;
}

/** The game itself: one level at a time, with the count, the hints, the pause and the result. */
export class Game implements Playable {
  readonly #options: GameOptions;
  /** -1 until one has been opened. */
  #level = -1;
  #round!: Round;
  #counters: HTMLElement[] = [];
  #hintPin = -1;
  /** Calls off the search for a hint. */
  #search: AbortController | undefined;

  readonly #title = find('title', HTMLElement);
  readonly #counts = find('counts', HTMLElement);
  readonly #counterTemplate = find('counter', HTMLTemplateElement);
  readonly #hint = find('hint', HTMLElement);
  readonly #hintButton = find('hint-button', HTMLButtonElement);
  readonly #tip = find('tip', HTMLElement);
  readonly #spoken = find('spoken', HTMLElement);
  readonly #pause = find('pause', HTMLDialogElement);
  readonly #result = find('result', HTMLElement);
  readonly #resultTitle = find('result-title', HTMLElement);
  readonly #resultText = find('result-text', HTMLElement);
  readonly #resultButton = find('result-button', HTMLButtonElement);

  constructor(options: GameOptions) {
    this.#options = options;
    const { stage, leaveFor } = options;
    onClick('restart', () => {
      if (isOn('game')) this.open(this.#level);
    });
    onClick('hint-button', () => void this.#showHint());
    onClick('result-button', () => {
      if (this.#round.outcome !== 'won') this.open(this.#level);
      else leaveFor(this.#isLast ? 'levels' : String(this.#level + 2));
    });

    onClick('pause-button', () => this.#openPause());
    onClick('resume', () => this.#pause.close());
    onClick('pause-restart', () => this.open(this.#level));
    onClick('pause-levels', () => leaveFor('levels'));
    onClick('pause-home', () => leaveFor(''));
    // However it closes: a button, Escape, or the back button of a phone.
    this.#pause.addEventListener('close', () => {
      if (isOn('game')) stage.resume();
    });
    document.addEventListener('visibilitychange', () => {
      // Nothing moves while the game is out of sight. If something was moving, wait to be told.
      if (document.hidden && isOn('game') && !this.#round.settled && this.acceptsPulls) this.#openPause();
    });
    addEventListener('keydown', this.#onKey);
  }

  /** Starts a level from the beginning. The first level is 0. */
  open(index: number): void {
    const { stage, save, feedback } = this.#options;
    // Starting again is instant. Only another board fades in.
    const isNew = index !== this.#level || !isOn('game');
    this.#level = index;
    const level = LEVELS[index]!;
    this.#round = new Round(level, DEFAULT_TUNING);
    save.opened(level.id);

    showScreen('game');
    this.#title.textContent = `Level ${index + 1}`;
    this.#hint.textContent = level.hint ?? '';
    this.#hint.hidden = !level.hint;
    this.#result.hidden = true;
    this.#forgetHint();
    feedback.start(this.#round.sim);
    stage.play(this);
    if (isNew) stage.appear();
    if (this.#pause.open) this.#pause.close();
    // Otherwise Space would press whichever button was used last, and not pull a pin.
    (document.activeElement as HTMLElement | null)?.blur();

    this.#counters = level.cups.map(({ colour }) => {
      const copy = this.#counterTemplate.content.cloneNode(true) as DocumentFragment;
      const counter = copy.firstElementChild as HTMLElement;
      if (colour) {
        counter.dataset.colour = colour;
        counter.querySelector('.mark')!.setAttribute('d', CUP_MARKS[colour]);
      }
      return counter;
    });
    this.#counts.replaceChildren(...this.#counters);
    this.#showCounts();
  }

  /** Stops whatever is going on, because another screen has opened. */
  close(): void {
    this.#forgetHint();
    if (this.#pause.open) this.#pause.close();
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

  get hintPin(): number {
    return this.#hintPin;
  }

  step(): void {
    const { feedback } = this.#options;
    this.#round.step();
    feedback.hear(this.sim);
    if (this.acceptsPulls) feedback.hearCups(this.#round);
  }

  pull(pin: number): boolean {
    const pulled = this.#round.pull(pin);
    if (pulled) this.#forgetHint();
    this.#options.feedback.pulled(pulled);
    return pulled;
  }

  afterFrame(): void {
    this.#showCounts();
    if (this.#round.outcome !== 'playing' && this.#result.hidden) this.#showResult();
  }

  get #isLast(): boolean {
    return this.#level === LEVELS.length - 1;
  }

  #openPause(): void {
    if (this.#pause.open) return;
    find('pause-title', HTMLElement).textContent = `Level ${this.#level + 1}: ${LEVELS[this.#level]!.name}`;
    this.#options.stage.pause();
    this.#pause.showModal();
  }

  async #showHint(): Promise<void> {
    if (!this.acceptsPulls || this.#search) return;
    this.#forgetHint();
    const search = new AbortController();
    this.#search = search;
    this.#hintButton.setAttribute('aria-busy', 'true');
    const hint = await findHint(this.#round, search.signal);
    if (hint === 'stopped' || search.signal.aborted) return;
    this.#stopSearch();
    if (hint === 'hopeless') {
      this.#say('This can no longer be won. Start again.');
      return;
    }
    this.#hintPin = hint;
    // Before the first pull the balls only shuffle a little, which changes nothing.
    const falling = !this.#round.settled && this.sim.pins.some(({ pulled }) => pulled);
    if (!falling) this.#spoken.textContent = `Pull ${this.#nameOf(hint)}`;
    else this.#say('Let the balls settle, then pull the marked pin.');
  }

  #say(message: string): void {
    this.#tip.textContent = message;
    this.#tip.hidden = false;
  }

  #forgetHint(): void {
    this.#stopSearch();
    this.#hintPin = -1;
    this.#tip.hidden = true;
    this.#spoken.textContent = '';
  }

  #stopSearch(): void {
    this.#search?.abort();
    this.#search = undefined;
    this.#hintButton.removeAttribute('aria-busy');
  }

  #nameOf(pin: number): string {
    return `pin ${this.#options.stage.placeOf(pin) + 1} of ${this.sim.pins.length}`;
  }

  #onKey = (event: KeyboardEvent): void => {
    if (!isOn('game') || this.#pause.open || event.ctrlKey || event.metaKey || event.altKey) return;
    const { stage } = this.#options;
    const key = event.key.toLowerCase();
    if (key === 'escape' || key === 'p') this.#openPause();
    else if (key === 'r') this.open(this.#level);
    else if (key === 'h') void this.#showHint();
    else if (key.startsWith('arrow') && this.acceptsPulls) {
      stage.choosePin(key === 'arrowright' || key === 'arrowdown' ? 1 : -1);
      if (stage.chosenPin !== -1) this.#spoken.textContent = this.#nameOf(stage.chosenPin);
      // The next Space or Enter is meant for the pin, not for a button.
      (document.activeElement as HTMLElement | null)?.blur();
    } else if ((key === ' ' || key === 'enter') && !(event.target instanceof HTMLButtonElement)) {
      if (!event.repeat) stage.pullChosen();
    } else return;
    // Escape must not also close the pause that it has just opened.
    event.preventDefault();
  };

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
    const { outcome, level, inCups } = this.#round;
    const { save, stage, feedback } = this.#options;
    this.#forgetHint();
    feedback.ended(outcome === 'won');
    this.#result.dataset.outcome = outcome;
    if (outcome === 'won') {
      for (const { outline } of level.cups) stage.celebrate(middleOfRim(outline));
      const balls = inCups.reduce((sum, count) => sum + count, 0);
      const before = save.best(level.id);
      save.finished(level.id, balls);
      this.#resultTitle.textContent = this.#isLast ? 'That was the last one!' : 'You did it!';
      this.#resultText.textContent = describeScore(balls, before);
      this.#resultButton.textContent = this.#isLast ? 'All levels' : 'Next level';
    } else {
      this.#resultTitle.textContent = 'Not this time';
      this.#resultText.textContent = REASONS[outcome];
      this.#resultButton.textContent = 'Try again';
    }
    this.#result.hidden = false;
    this.#resultButton.focus({ preventScroll: true });
  }
}

function middleOfRim(outline: readonly Point[]): Point {
  const [from, to] = [outline[0]!, outline.at(-1)!];
  return [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
}

function describeScore(balls: number, before: number | undefined): string {
  if (before === undefined || balls === before) return `${balls} balls landed.`;
  return balls > before ? `${balls} balls landed, your best yet!` : `${balls} balls landed. Your best is ${before}.`;
}
