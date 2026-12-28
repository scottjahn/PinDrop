import { makeSound, SAMPLE_RATE, SOUND_NAMES, type SoundName, VOLUMES } from './samples.ts';

/** More sounds than this at once only turn into noise. */
const MOST_AT_ONCE = 24;

export interface Playing {
  /** From 0 to 1. */
  readonly volume?: number;
  /** 2 is an octave higher. */
  readonly pitch?: number;
  /** From -1 for the left to 1 for the right. */
  readonly side?: number;
}

/** Whatever can make the sounds of the game. */
export interface Player {
  play(name: SoundName, how?: Playing): void;
}

/** Plays sounds through the device's speaker. Without one, or without permission, it stays silent. */
export class Speaker implements Player {
  #enabled = true;
  #context: AudioContext | undefined;
  #output: AudioNode | undefined;
  readonly #sounds = new Map<SoundName, AudioBuffer>();
  #active = 0;
  #waking = false;

  constructor() {
    // Browsers only allow sound once the player has touched something, and may take it away again
    // when the game was in the background.
    for (const event of ['pointerdown', 'pointerup', 'keydown', 'click']) {
      addEventListener(event, () => this.#wake(), { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.#context?.suspend();
      else if (this.#context) this.#wake();
    });
    this.#prepare([...SOUND_NAMES]);
  }

  set enabled(enabled: boolean) {
    this.#enabled = enabled;
    if (!enabled) void this.#context?.suspend();
    // Turned on just now by the player, and not while the game is still starting.
    else if (navigator.userActivation?.isActive) this.#wake();
  }

  play(name: SoundName, { volume = 1, pitch = 1, side = 0 }: Playing = {}): void {
    const context = this.#context;
    // Sounds sent to a sleeping speaker would all come out at once when it wakes.
    if (!this.#enabled || !context || (context.state !== 'running' && !this.#waking)) return;
    if (this.#active >= MOST_AT_ONCE) return;

    const source = new AudioBufferSourceNode(context, { buffer: this.#sound(name), playbackRate: pitch });
    const gain = new GainNode(context, { gain: volume * VOLUMES[name] });
    // Only a little to the side, because one ear may have to do.
    const panner = new StereoPannerNode(context, { pan: side * 0.5 });
    source.connect(gain).connect(panner).connect(this.#output!);
    this.#active++;
    source.addEventListener('ended', () => {
      this.#active--;
      panner.disconnect();
    });
    source.start();
  }

  #wake(): void {
    if (!this.#enabled || this.#waking || document.hidden || this.#context?.state === 'running') return;
    try {
      this.#context ??= this.#open();
    } catch (error) {
      console.warn('There will be no sound', error);
      this.#enabled = false;
      return;
    }
    this.#waking = true;
    const done = (): void => void (this.#waking = false);
    this.#context.resume().then(done, done);
    // Without permission, some browsers never answer.
    setTimeout(done, 300);
  }

  #open(): AudioContext {
    // On an iPhone, this lets the player's own music go on.
    const { audioSession } = navigator as { audioSession?: { type: string } };
    if (audioSession) audioSession.type = 'ambient';
    const context = new AudioContext({ latencyHint: 'interactive' });
    // Holds back many sounds at once, which together would be too loud to play cleanly.
    const limiter = new DynamicsCompressorNode(context, { threshold: -14, knee: 10, ratio: 8, attack: 0.002, release: 0.15 });
    limiter.connect(context.destination);
    this.#output = limiter;
    return context;
  }

  #sound(name: SoundName): AudioBuffer {
    let sound = this.#sounds.get(name);
    if (!sound) {
      const samples = makeSound(name);
      sound = new AudioBuffer({ length: samples.length, sampleRate: SAMPLE_RATE });
      sound.copyToChannel(samples, 0);
      this.#sounds.set(name, sound);
    }
    return sound;
  }

  /** Makes the sounds one by one while nothing else is going on, so that the first pull is not late. */
  #prepare(left: SoundName[]): void {
    const name = left.pop();
    if (!name || !('AudioBuffer' in globalThis)) return;
    setTimeout(() => {
      this.#sound(name);
      this.#prepare(left);
    }, 30);
  }
}
