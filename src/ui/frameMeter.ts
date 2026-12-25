/** A frame that took longer than this missed its turn on a 60 Hz screen. */
const SLOW_FRAME_MS = 25;

export interface FrameReport {
  readonly fps: number;
  readonly frames: number;
  readonly slowFrames: number;
  /** Average time per frame spent on each job. */
  readonly physicsMs: number;
  readonly drawingMs: number;
}

export class FrameMeter {
  #frames = 0;
  #slow = 0;
  #elapsed = 0;
  #physics = 0;
  #drawing = 0;

  get elapsedMs(): number {
    return this.#elapsed;
  }

  add(frameMs: number, physicsMs: number, drawingMs: number): void {
    this.#frames++;
    this.#elapsed += frameMs;
    this.#physics += physicsMs;
    this.#drawing += drawingMs;
    if (frameMs > SLOW_FRAME_MS) this.#slow++;
  }

  /** Sums up the frames since the last call, and starts again. */
  take(): FrameReport {
    const frames = Math.max(1, this.#frames);
    const report = {
      fps: this.#elapsed > 0 ? (this.#frames * 1000) / this.#elapsed : 0,
      frames: this.#frames,
      slowFrames: this.#slow,
      physicsMs: this.#physics / frames,
      drawingMs: this.#drawing / frames,
    };
    this.#frames = this.#slow = this.#elapsed = this.#physics = this.#drawing = 0;
    return report;
  }
}
