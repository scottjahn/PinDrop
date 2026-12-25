import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import { BOARD } from './board.ts';
import { CUP_RADIUS, type Layout, layOutPile, PIN_RADIUS, type PinSpec, type Point, WALL_RADIUS } from './level.ts';
import type { Tuning } from './tuning.ts';

export const TICKS_PER_SECOND = 60;

/** Ticks a pin takes to reach full speed, so that it does not jerk the balls. */
const PIN_RAMP_TICKS = 5;

/** Balls this far outside the board are out of play. */
const OUT_MARGIN = 1;

/** Balls count as touching when their centres are within this many diameters. */
const TOUCH = 1.05;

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
 * The balls and pins of one level in motion. The rules are in round.ts. It advances in fixed
 * ticks, and the same layout, tuning and pulls always give the same result, on any device. To keep that true, use nothing in here that can
 * vary: no clocks, no Math.random, no frame times.
 */
export class Simulation {
  readonly layout: Layout;
  readonly tuning: Readonly<Tuning>;
  readonly pins: readonly Pin[];
  /** Ball centres as x, y, x, y... after the latest tick, and after the one before it. */
  readonly positions: Float32Array;
  readonly previousPositions: Float32Array;
  /** For each ball, 1 if it has its colour and 0 while it is grey. */
  readonly coloured: Uint8Array;
  /** For each ball, 1 once it has left the board. */
  readonly out: Uint8Array;
  tick = 0;

  readonly #world: RAPIER.World;
  readonly #balls: RAPIER.RigidBody[];
  readonly #pinBodies: PinBody[];
  readonly #scratch = { x: 0, y: 0 };

  /** Copies `source` as it stands if there is one, and otherwise sets up the layout afresh. */
  constructor(layout: Layout, tuning: Readonly<Tuning>, source?: Simulation) {
    this.layout = layout;
    this.tuning = tuning;
    if (source) {
      const world = RAPIER.World.restoreSnapshot(source.#world.takeSnapshot());
      this.#world = world;
      this.#balls = source.#balls.map((ball) => world.getRigidBody(ball.handle));
      this.#pinBodies = source.#pinBodies.map((pin) => ({
        ...pin,
        // A pin that is out has no body left to look up, and nothing uses it again.
        body: pin.removed ? pin.body : world.getRigidBody(pin.body.handle),
      }));
      this.pins = source.pins.map((pin) => ({ ...pin }));
      this.positions = source.positions.slice();
      this.previousPositions = source.previousPositions.slice();
      this.coloured = source.coloured.slice();
      this.out = source.out.slice();
      this.tick = source.tick;
      return;
    }

    this.#world = new RAPIER.World({ x: 0, y: tuning.gravity });
    this.#world.timestep = 1 / TICKS_PER_SECOND;

    for (const wall of layout.walls) this.#addLine(wall, WALL_RADIUS);
    this.#addLine(layout.cup, CUP_RADIUS);

    this.pins = layout.pins.map(({ tip, handle }) => {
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

    const balls = layout.piles.flatMap((pile) =>
      layOutPile(pile, tuning.ballRadius).map((at) => ({ at, coloured: !pile.grey })),
    );
    this.coloured = Uint8Array.from(balls, (ball) => (ball.coloured ? 1 : 0));
    this.out = new Uint8Array(balls.length);
    this.#balls = balls.map(({ at: [x, y] }) => {
      const body = this.#world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y).setCcdEnabled(true),
      );
      this.#world.createCollider(this.#surface(RAPIER.ColliderDesc.ball(tuning.ballRadius)), body);
      return body;
    });

    this.positions = new Float32Array(balls.length * 2);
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
    this.#retireBalls();
    this.#spreadColour();
    this.tick++;
  }

  /** The furthest any ball in play moved in the latest tick, in board units. */
  largestMove(): number {
    let largest = 0;
    for (let ball = 0; ball < this.out.length; ball++) {
      if (this.out[ball]) continue;
      const x = this.positions[ball * 2]! - this.previousPositions[ball * 2]!;
      const y = this.positions[ball * 2 + 1]! - this.previousPositions[ball * 2 + 1]!;
      largest = Math.max(largest, x * x + y * y);
    }
    return Math.sqrt(largest);
  }

  /** Balls that have got out of the board, which should never happen on a closed one. */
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

  /** An independent copy that carries on exactly as this one would. */
  fork(): Simulation {
    return new Simulation(this.layout, this.tuning, this);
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

  #retireBalls(): void {
    this.#balls.forEach((ball, i) => {
      if (this.out[i]) return;
      const x = this.positions[i * 2]!;
      const y = this.positions[i * 2 + 1]!;
      if (x > -OUT_MARGIN && x < BOARD.width + OUT_MARGIN && y < BOARD.height + OUT_MARGIN) return;
      this.out[i] = 1;
      ball.setEnabled(false);
    });
  }

  /**
   * Colours every grey ball that touches a coloured one. Colour moves one ball further each
   * tick, so it runs through a pile as a ripple.
   */
  #spreadColour(): void {
    const reach = (this.tuning.ballRadius * 2 * TOUCH) ** 2;
    const touched: number[] = [];
    for (let grey = 0; grey < this.coloured.length; grey++) {
      if (this.coloured[grey] || this.out[grey]) continue;
      for (let other = 0; other < this.coloured.length; other++) {
        if (!this.coloured[other] || this.out[other]) continue;
        const x = this.positions[grey * 2]! - this.positions[other * 2]!;
        const y = this.positions[grey * 2 + 1]! - this.positions[other * 2 + 1]!;
        if (x * x + y * y <= reach) {
          touched.push(grey);
          break;
        }
      }
    }
    for (const ball of touched) this.coloured[ball] = 1;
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
