import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import { BOARD } from './board.ts';
import { CUP_RADIUS, type Level, PIN_RADIUS, type PinSpec, type Point, WALL_RADIUS } from './level.ts';
import type { Tuning } from './tuning.ts';

export const TICKS_PER_SECOND = 60;

/** Ticks a pin takes to reach full speed, so that it does not jerk the balls. */
const PIN_RAMP_TICKS = 5;

/** Must finish before the first Simulation is made. */
export async function loadPhysics(): Promise<void> {
  await RAPIER.init();
}

export interface Pin extends PinSpec {
  readonly length: number;
  /** Unit vector from tip to handle. */
  readonly direction: Point;
  pulled: boolean;
  /** How far it has slid out. It holds nothing once this reaches `length`. */
  travel: number;
  previousTravel: number;
}

interface PinBody {
  readonly body: RAPIER.RigidBody;
  readonly centre: Point;
  speed: number;
  removed: boolean;
}

/**
 * One level being played. It advances in fixed ticks, and the same level, tuning and pulls
 * always give the same result, on any device. To keep that true, use nothing in here that can
 * vary: no clocks, no Math.random, no frame times.
 */
export class Simulation {
  readonly level: Level;
  readonly tuning: Readonly<Tuning>;
  readonly pins: readonly Pin[];
  /** Ball centres as x, y, x, y... after the latest tick, and after the one before it. */
  readonly positions: Float32Array;
  readonly previousPositions: Float32Array;
  tick = 0;

  readonly #world: RAPIER.World;
  readonly #balls: RAPIER.RigidBody[];
  readonly #pinBodies: PinBody[];
  readonly #scratch = { x: 0, y: 0 };

  constructor(level: Level, tuning: Readonly<Tuning>) {
    this.level = level;
    this.tuning = tuning;
    this.#world = new RAPIER.World({ x: 0, y: tuning.gravity });
    this.#world.timestep = 1 / TICKS_PER_SECOND;

    for (const wall of level.walls) this.#addLine(wall, WALL_RADIUS);
    this.#addLine(level.cup, CUP_RADIUS);

    this.pins = level.pins.map(({ tip, handle }) => {
      const length = distance(tip, handle);
      const direction = [(handle[0] - tip[0]) / length, (handle[1] - tip[1]) / length] as const;
      return { tip, handle, length, direction, pulled: false, travel: 0, previousTravel: 0 };
    });
    this.#pinBodies = this.pins.map(({ tip, handle }) => {
      const centre = [(tip[0] + handle[0]) / 2, (tip[1] + handle[1]) / 2] as const;
      const body = this.#world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...centre).setRotation(angle(tip, handle)),
      );
      this.#world.createCollider(this.#surface(rod(tip, handle, PIN_RADIUS)), body);
      return { body, centre, speed: 0, removed: false };
    });

    this.#balls = level.balls.map(([x, y]) => {
      const body = this.#world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y).setCcdEnabled(true),
      );
      this.#world.createCollider(this.#surface(RAPIER.ColliderDesc.ball(tuning.ballRadius)), body);
      return body;
    });

    this.positions = new Float32Array(level.balls.length * 2);
    this.#readPositions();
    this.previousPositions = this.positions.slice();
  }

  /** Starts a pin sliding out. Returns false if it was already pulled. */
  pull(index: number): boolean {
    const pin = this.pins[index];
    if (!pin || pin.pulled) return false;
    pin.pulled = true;
    return true;
  }

  step(): void {
    this.previousPositions.set(this.positions);
    this.#slidePins();
    this.#world.step();
    this.#readPositions();
    this.tick++;
  }

  /** Balls that have got out of the board, which should never happen on a closed level. */
  countEscaped(): number {
    let escaped = 0;
    for (let i = 0; i < this.positions.length; i += 2) {
      const x = this.positions[i]!;
      const y = this.positions[i + 1]!;
      if (x < 0 || x > BOARD.width || y > BOARD.height) escaped++;
    }
    return escaped;
  }

  countMoving(): number {
    return this.#balls.reduce((count, ball) => count + (ball.isSleeping() ? 0 : 1), 0);
  }

  /** A short code for the exact position of every ball. Equal codes mean an identical game. */
  fingerprint(): string {
    const bytes = new Uint8Array(this.positions.buffer);
    let hash = 0x811c9dc5;
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193);
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  /** The physics engine's memory is not garbage collected, so call this when done. */
  free(): void {
    this.#world.free();
  }

  #slidePins(): void {
    const fullSpeed = this.tuning.pinSpeed / TICKS_PER_SECOND;
    this.pins.forEach((pin, i) => {
      pin.previousTravel = pin.travel;
      const slider = this.#pinBodies[i]!;
      if (!pin.pulled || slider.removed) return;

      slider.speed = Math.min(fullSpeed, slider.speed + fullSpeed / PIN_RAMP_TICKS);
      pin.travel = Math.min(pin.length, pin.travel + slider.speed);
      if (pin.travel >= pin.length) {
        this.#world.removeRigidBody(slider.body);
        slider.removed = true;
        return;
      }
      slider.body.setNextKinematicTranslation({
        x: slider.centre[0] + pin.direction[0] * pin.travel,
        y: slider.centre[1] + pin.direction[1] * pin.travel,
      });
    });
  }

  #readPositions(): void {
    this.#balls.forEach((ball, i) => {
      ball.translation(this.#scratch);
      this.positions[i * 2] = this.#scratch.x;
      this.positions[i * 2 + 1] = this.#scratch.y;
    });
  }

  /** Lines are built from rods with round ends, so corners have no gaps or snags. */
  #addLine(points: readonly Point[], radius: number): void {
    for (let i = 1; i < points.length; i++) {
      const from = points[i - 1]!;
      const to = points[i]!;
      this.#world.createCollider(
        this.#surface(rod(from, to, radius))
          .setTranslation((from[0] + to[0]) / 2, (from[1] + to[1]) / 2)
          .setRotation(angle(from, to)),
      );
    }
  }

  #surface(shape: RAPIER.ColliderDesc): RAPIER.ColliderDesc {
    return shape.setRestitution(this.tuning.bounce).setFriction(this.tuning.friction);
  }
}

/** sqrt is exact on every device; Math.hypot is not. */
function distance(a: Point, b: Point): number {
  const x = b[0] - a[0];
  const y = b[1] - a[1];
  return Math.sqrt(x * x + y * y);
}

/** Rapier's rods stand upright, so this is the turn away from vertical. */
function angle(from: Point, to: Point): number {
  // atan2 may differ in its last digit between browsers. Rounding hides that.
  return Math.fround(Math.atan2(from[0] - to[0], to[1] - from[1]));
}

function rod(from: Point, to: Point, radius: number): RAPIER.ColliderDesc {
  return RAPIER.ColliderDesc.capsule(distance(from, to) / 2, radius);
}
