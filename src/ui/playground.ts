import { makeTestBoard } from '../levels/testBoard.ts';
import { PHONE_TEST, pullOnTime } from '../levels/phoneTest.ts';
import { CanvasRenderer } from '../render/canvasRenderer.ts';
import { FixedClock } from '../render/clock.ts';
import { toBoard } from '../render/viewport.ts';
import { Simulation } from '../sim/simulation.ts';
import { find } from './dom.ts';
import { FrameMeter, type FrameReport } from './frameMeter.ts';
import { PinInput } from './pinInput.ts';
import { buildTuningPanel, DEFAULT_SETTINGS, type TestSettings } from './tuningPanel.ts';

/** The M1 test board: play with the physics, tune it, and measure it on a phone. */
export function startPlayground(): void {
  const stage = find('stage', HTMLElement);
  const canvas = find('board', HTMLCanvasElement);
  const stats = find('stats', HTMLElement);
  const panel = find('tuning', HTMLElement);
  const tune = find('tune', HTMLButtonElement);
  const runTest = find('phone-test', HTMLButtonElement);
  const result = find('test-result', HTMLElement);

  const renderer = new CanvasRenderer(canvas);
  const meter = new FrameMeter();
  let settings: Readonly<TestSettings> = DEFAULT_SETTINGS;
  let clock = new FixedClock();
  let sim = build(settings);
  let testing = false;

  const input = new PinInput({
    canvas,
    pins: () => (testing ? [] : sim.pins),
    toBoard: (x, y) => toBoard(renderer.view, x * devicePixelRatio, y * devicePixelRatio),
    scale: () => renderer.view.scale / devicePixelRatio,
    pull: (pin) => sim.pull(pin),
  });

  function restart(next: Readonly<TestSettings>): void {
    input.release();
    sim.free();
    sim = build(next);
    clock = new FixedClock();
    meter.take();
  }

  function endTest(message: string): void {
    testing = false;
    runTest.disabled = false;
    result.textContent = message;
    showPanel(true);
  }

  function showPanel(open: boolean): void {
    panel.hidden = !open;
    tune.setAttribute('aria-expanded', String(open));
  }

  function tick(): void {
    if (testing) pullOnTime(sim, PHONE_TEST.pulls);
    sim.step();
    if (testing && sim.tick === PHONE_TEST.ticks) endTest(describe(meter.take(), sim));
  }

  buildTuningPanel(panel, (next) => {
    settings = next;
    testing = false;
    runTest.disabled = false;
    restart(settings);
  });
  tune.addEventListener('click', () => showPanel(panel.hidden !== false));
  find('restart', HTMLButtonElement).addEventListener('click', () => {
    if (testing) endTest('Test stopped.');
    restart(settings);
  });
  runTest.addEventListener('click', () => {
    showPanel(false);
    runTest.disabled = true;
    // Always the same board, whatever the sliders say, or results could not be compared.
    restart({ ...DEFAULT_SETTINGS, ballCount: PHONE_TEST.ballCount });
    testing = true;
  });
  document.addEventListener('visibilitychange', () => {
    if (testing && document.hidden) endTest('Test stopped because the game was in the background. Run it again.');
  });

  new ResizeObserver(() => {
    // Match the screen's real pixels so that edges stay sharp.
    renderer.resize(
      Math.max(1, Math.round(stage.clientWidth * devicePixelRatio)),
      Math.max(1, Math.round(stage.clientHeight * devicePixelRatio)),
    );
    renderer.draw(sim, clock.blend, input.pressed);
  }).observe(stage);

  let last = performance.now();
  function frame(now: number): void {
    const elapsed = Math.max(0, now - last);
    last = now;
    const start = performance.now();
    for (let ticks = clock.advance(elapsed); ticks > 0; ticks--) tick();
    const stepped = performance.now();
    renderer.draw(sim, clock.blend, input.pressed);
    meter.add(elapsed, stepped - start, performance.now() - stepped);

    // A test reads the meter itself when it ends.
    if (!testing && meter.elapsedMs >= 500) {
      const { fps, physicsMs, drawingMs } = meter.take();
      stats.textContent = `${fps.toFixed(0)} fps · physics ${physicsMs.toFixed(1)} ms · drawing ${drawingMs.toFixed(1)} ms`;
    } else if (testing) {
      stats.textContent = `Testing… ${Math.ceil((PHONE_TEST.ticks - sim.tick) / 60)}`;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function build(settings: Readonly<TestSettings>): Simulation {
  const { ballCount, ...tuning } = settings;
  return new Simulation(makeTestBoard(ballCount, tuning.ballRadius), tuning);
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
