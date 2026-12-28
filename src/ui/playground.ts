import { makeTestBoard } from '../levels/testBoard.ts';
import { PHONE_TEST, pullOnTime } from '../levels/phoneTest.ts';
import { Simulation } from '../sim/simulation.ts';
import { find, isOn, onClick, showScreen } from './dom.ts';
import type { Feedback } from './feedback.ts';
import type { FrameReport } from './frameMeter.ts';
import type { Playable, Stage } from './stage.ts';
import { buildTuningPanel, DEFAULT_SETTINGS, type TestSettings } from './tuningPanel.ts';

/** The physics test board: try the feel, tune it, and measure it on a phone. */
export class Playground implements Playable {
  sim!: Simulation;
  readonly markedBall = -1;
  readonly #stage: Stage;
  readonly #feedback: Feedback;
  #settings: Readonly<TestSettings> = DEFAULT_SETTINGS;
  #testing = false;

  readonly #stats = find('stats', HTMLElement);
  readonly #panel = find('tuning', HTMLElement);
  readonly #tune = find('tune', HTMLButtonElement);
  readonly #runTest = find('phone-test', HTMLButtonElement);
  readonly #result = find('test-result', HTMLElement);

  constructor(stage: Stage, feedback: Feedback) {
    this.#stage = stage;
    this.#feedback = feedback;
    buildTuningPanel(this.#panel, (settings) => {
      this.#settings = settings;
      this.#setTesting(false);
      this.#restart(settings);
    });
    this.#tune.addEventListener('click', () => this.#showPanel(this.#panel.hidden !== false));
    this.#runTest.addEventListener('click', () => {
      this.#showPanel(false);
      // Always the same board, whatever the sliders say, or results could not be compared.
      this.#restart({ ...DEFAULT_SETTINGS, ballCount: PHONE_TEST.ballCount });
      this.#setTesting(true);
    });
    onClick('restart', () => {
      if (!isOn('test')) return;
      if (this.#testing) this.#endTest('Test stopped.');
      this.#restart(this.#settings);
    });
    document.addEventListener('visibilitychange', () => {
      if (this.#testing && document.hidden && isOn('test')) {
        this.#endTest('Test stopped because the game was in the background. Run it again.');
      }
    });
  }

  open(): void {
    showScreen('test');
    find('title', HTMLElement).textContent = 'Physics';
    this.#setTesting(false);
    this.#restart(this.#settings);
  }

  get acceptsPulls(): boolean {
    return !this.#testing;
  }

  pull(pin: number): boolean {
    const pulled = this.sim.pull(pin);
    this.#feedback.pulled(pulled);
    return pulled;
  }

  step(): void {
    if (this.#testing) pullOnTime(this.sim, PHONE_TEST.pulls);
    this.sim.step();
    this.#feedback.hear(this.sim);
    if (this.#testing && this.sim.tick === PHONE_TEST.ticks) {
      this.#endTest(describe(this.#stage.meter.take(), this.sim));
    }
  }

  afterFrame(): void {
    const { meter } = this.#stage;
    // A test reads the meter itself when it ends.
    if (this.#testing) {
      this.#stats.textContent = `Testing… ${Math.ceil((PHONE_TEST.ticks - this.sim.tick) / 60)}`;
    } else if (meter.elapsedMs >= 500) {
      const { fps, physicsMs, drawingMs } = meter.take();
      this.#stats.textContent = `${fps.toFixed(0)} fps · physics ${physicsMs.toFixed(1)} ms · drawing ${drawingMs.toFixed(1)} ms`;
    }
  }

  #restart({ ballCount, ...tuning }: Readonly<TestSettings>): void {
    this.sim = new Simulation(makeTestBoard(ballCount, tuning.ballRadius), tuning);
    this.#feedback.start(this.sim);
    this.#stage.play(this);
  }

  #setTesting(testing: boolean): void {
    this.#testing = testing;
    this.#runTest.disabled = testing;
  }

  #endTest(message: string): void {
    this.#setTesting(false);
    this.#result.textContent = message;
    this.#showPanel(true);
  }

  #showPanel(open: boolean): void {
    this.#panel.hidden = !open;
    this.#tune.setAttribute('aria-expanded', String(open));
  }
}

function describe({ fps, frames, slowFrames, physicsMs, drawingMs }: FrameReport, sim: Simulation): string {
  const fingerprint = sim.fingerprint();
  return [
    `Speed: ${fps.toFixed(1)} fps, ${slowFrames} slow of ${frames} frames`,
    `Work: physics ${physicsMs.toFixed(1)} ms, drawing ${drawingMs.toFixed(1)} ms`,
    `Same result as the PC: ${fingerprint === PHONE_TEST.fingerprint ? 'yes' : `NO (${fingerprint})`}`,
    `Escaped balls: ${sim.countEscaped()}`,
  ].join('\n');
}
