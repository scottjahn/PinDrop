import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import { BOARD } from './board.ts';
import { distance, gapBetweenLines, gapToPath } from './geometry.ts';
import {
  BLAST_RADIUS, BOMB_RADIUS, CUP_RADIUS, LAVA_RADIUS, type Layout, layOutPile, type Pile, PIN_RADIUS, type PinSpec,
  type Point, RING_RADIUS, WALL_RADIUS,
} from './level.ts';
import type { Tuning } from './tuning.ts';

export const TICKS_PER_SECOND = 60;

/** Ticks a pin takes to reach full speed, so that it does not jerk the balls. */
const PIN_RAMP_TICKS = 5;

/** Pieces this far outside the board are out of play. */
const OUT_MARGIN = 1;

/** Pieces count as touching when they are this much of their size apart, or less. */
const TOUCH = 1.05;

/** What a piece is. Balls come first in every list, and bombs after them. */
export const PIECE = { grey: 0, mixed: 1, red: 2, blue: 3, bomb: 4 } as const;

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

/** Something to show on the board, where and when it happened. */
export interface Effect {
  readonly kind: 'blast' | 'burn';
  readonly at: Point;
  readonly tick: number;
}

interface PinBody {
  readonly body: RAPIER.RigidBody;
  readonly centre: Point;
  speed: number;
  removed: boolean;
}

/**
 * The balls, bombs and pins of one level in motion. The rules are in round.ts. It advances in
 * fixed ticks, and the same layout, tuning and pulls always give the same result, on any device.
 * To keep that true, use nothing in here that can vary: no clocks, no Math.random, no frame times.
 */
export class Simulation {
  readonly layout: Layout;
  readonly tuning: Readonly<Tuning>;
  readonly pins: readonly Pin[];
  /** Where each piece is, as x, y, x, y... after the latest tick, and after the one before it. */
  readonly positions: Float32Array;
  readonly previousPositions: Float32Array;
  /** What each piece is, as a PIECE. Grey balls change when they take on a colour. */
  readonly pieces: Uint8Array;
  /** For each piece, 1 once it has left the board or been destroyed. */
  readonly out: Uint8Array;
  readonly effects: Effect[] = [];
  tick = 0;

  readonly #world: RAPIER.World;
  readonly #bodies: RAPIER.RigidBody[];
  readonly #pinBodies: PinBody[];
  readonly #scratch = { x: 0, y: 0 };

  /** Copies `source` as it stands if there is one, and otherwise sets up the layout afresh. */
  constructor(layout: Layout, tuning: Readonly<Tuning>, source?: Simulation) {
    this.layout = layout;
    this.tuning = tuning;
    if (source) {
      const world = RAPIER.World.restoreSnapshot(source.#world.takeSnapshot());
      this.#world = world;
      this.#bodies = source.#bodies.map((body) => world.getRigidBody(body.handle));
      this.#pinBodies = source.#pinBodies.map((pin) => ({
        ...pin,
        // A pin that is out has no body left to look up, and nothing uses it again.
        body: pin.removed ? pin.body : world.getRigidBody(pin.body.handle),
      }));
      this.pins = source.pins.map((pin) => ({ ...pin }));
      this.positions = source.positions.slice();
      this.previousPositions = source.previousPositions.slice();
      this.pieces = source.pieces.slice();
      this.out = source.out.slice();
      this.effects.push(...source.effects);
      this.tick = source.tick;
      return;
    }

    this.#world = new RAPIER.World({ x: 0, y: tuning.gravity });
    this.#world.timestep = 1 / TICKS_PER_SECOND;

    for (const wall of layout.walls) this.#addLine(wall, WALL_RADIUS);
    for (const { outline } of layout.cups) this.#addLine(outline, CUP_RADIUS);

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

    const pieces = [
      ...layout.piles.flatMap((pile) =>
        layOutPile(pile, tuning.ballRadius).map((at) => ({ at, piece: pieceOf(pile), radius: tuning.ballRadius })),
      ),
      ...(layout.bombs ?? []).map((at) => ({ at, piece: PIECE.bomb, radius: BOMB_RADIUS })),
    ];
    this.pieces = Uint8Array.from(pieces, ({ piece }) => piece);
    this.out = new Uint8Array(pieces.length);
    this.#bodies = pieces.map(({ at: [x, y], radius }) => {
      const body = this.#world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y).setCcdEnabled(true),
      );
      this.#world.createCollider(this.#surface(RAPIER.ColliderDesc.ball(radius)), body);
      return body;
    });

    this.positions = new Float32Array(pieces.length * 2);
    this.#readPositions();
    this.previousPositions = this.positions.slice();
  }

  /** The pin that stops another from sliding out, because its ring would hit it. -1 if none does. */
  blockerOf(index: number): number {
    const pin = this.pins[index];
    if (!pin || pin.pulled) return -1;
    const { handle, direction, length } = pin;
    const end: Point = [handle[0] + direction[0] * length, handle[1] + direction[1] * length];
    return this.pins.findIndex(
      (other, i) =>
        i !== index && !other.pulled && gapBetweenLines(handle, end, other.tip, other.handle) < RING_RADIUS + PIN_RADIUS,
    );
  }

  canPull(index: number): boolean {
    const pin = this.pins[index];
    return pin !== undefined && !pin.pulled && this.blockerOf(index) === -1;
  }

  /** Starts a pin sliding out. Returns false if it is already out, or blocked. */
  pull(index: number): boolean {
    const pin = this.pins[index];
    if (!pin || !this.canPull(index)) return false;
    pin.pulled = true;
    return true;
  }

  step(): void {
    this.previousPositions.set(this.positions);
    this.#slidePins();
    this.#world.step();
    this.#readPositions();
    this.tick++;
    this.#removeStrays();
    this.#burn();
    this.#explode();
    this.#spreadColour();
  }

  /** The furthest any piece in play moved in the latest tick, in board units. */
  largestMove(): number {
    let largest = 0;
    for (let i = 0; i < this.out.length; i++) {
      if (this.out[i]) continue;
      const x = this.positions[i * 2]! - this.previousPositions[i * 2]!;
      const y = this.positions[i * 2 + 1]! - this.previousPositions[i * 2 + 1]!;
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
    return this.#bodies.reduce((count, body) => count + (body.isSleeping() ? 0 : 1), 0);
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
    this.#bodies.forEach((body, i) => {
      body.translation(this.#scratch);
      this.positions[i * 2] = this.#scratch.x;
      this.positions[i * 2 + 1] = this.#scratch.y;
    });
  }

  #at(piece: number): Point {
    return [this.positions[piece * 2]!, this.positions[piece * 2 + 1]!];
  }

  #remove(piece: number): void {
    this.out[piece] = 1;
    this.#bodies[piece]!.setEnabled(false);
  }

  #removeStrays(): void {
    for (let i = 0; i < this.out.length; i++) {
      if (this.out[i]) continue;
      const [x, y] = this.#at(i);
      const near = x > -OUT_MARGIN && x < BOARD.width + OUT_MARGIN && y < BOARD.height + OUT_MARGIN;
      if (!near) this.#remove(i);
    }
  }

  /** Lava has no body to bounce off: whatever reaches it is gone. */
  #burn(): void {
    if (!this.layout.lava?.length) return;
    for (let i = 0; i < this.out.length; i++) {
      // Bombs go off instead. See #explode.
      if (this.out[i] || this.pieces[i] === PIECE.bomb || !this.#touchesLava(i, this.tuning.ballRadius)) continue;
      this.effects.push({ kind: 'burn', at: this.#at(i), tick: this.tick });
      this.#remove(i);
    }
  }

  #touchesLava(piece: number, radius: number): boolean {
    const at = this.#at(piece);
    return (this.layout.lava ?? []).some((path) => gapToPath(at, path) <= radius + LAVA_RADIUS);
  }

  /** Sets off every bomb that is touched, and every bomb caught in a blast. */
  #explode(): void {
    const reach = (this.tuning.ballRadius + BOMB_RADIUS) * TOUCH;
    const lit: number[] = [];
    this.pieces.forEach((piece, bomb) => {
      if (piece !== PIECE.bomb || this.out[bomb]) return;
      if (this.#touchesLava(bomb, BOMB_RADIUS) || this.#nearBomb(bomb, reach).some((i) => this.pieces[i] !== PIECE.bomb)) {
        lit.push(bomb);
      }
    });
    for (const bomb of lit) {
      if (this.out[bomb]) continue;
      this.effects.push({ kind: 'blast', at: this.#at(bomb), tick: this.tick });
      this.#remove(bomb);
      for (const caught of this.#nearBomb(bomb, BLAST_RADIUS)) {
        // `lit` grows as it is worked through, so blasts can set off a chain.
        if (this.pieces[caught] === PIECE.bomb) lit.push(caught);
        else this.#remove(caught);
      }
    }
  }

  /** The pieces in play within `reach` of a bomb. */
  #nearBomb(bomb: number, reach: number): number[] {
    const at = this.#at(bomb);
    const near: number[] = [];
    for (let i = 0; i < this.out.length; i++) {
      if (i !== bomb && !this.out[i] && distance(at, this.#at(i)) <= reach) near.push(i);
    }
    return near;
  }

  /**
   * Gives every grey ball that touches a coloured one its colour. Colour moves one ball further
   * each tick, so it runs through a pile as a ripple.
   */
  #spreadColour(): void {
    const reach = (this.tuning.ballRadius * 2 * TOUCH) ** 2;
    const touched: [ball: number, piece: number][] = [];
    for (let grey = 0; grey < this.pieces.length; grey++) {
      if (this.pieces[grey] !== PIECE.grey || this.out[grey]) continue;
      for (let other = 0; other < this.pieces.length; other++) {
        const piece = this.pieces[other]!;
        if (piece === PIECE.grey || piece === PIECE.bomb || this.out[other]) continue;
        const x = this.positions[grey * 2]! - this.positions[other * 2]!;
        const y = this.positions[grey * 2 + 1]! - this.positions[other * 2 + 1]!;
        if (x * x + y * y <= reach) {
          touched.push([grey, piece]);
          break;
        }
      }
    }
    for (const [ball, piece] of touched) this.pieces[ball] = piece;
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

function pieceOf({ grey, colour }: Pile): number {
  if (grey) return PIECE.grey;
  return colour ? PIECE[colour] : PIECE.mixed;
}

/** Rapier's rods stand upright, so this is the turn away from vertical. */
function angle(from: Point, to: Point): number {
  // atan2 may differ in its last digit between browsers. Rounding hides that.
  return Math.fround(Math.atan2(from[0] - to[0], to[1] - from[1]));
}

function rod(from: Point, to: Point, radius: number): RAPIER.ColliderDesc {
  return RAPIER.ColliderDesc.capsule(distance(from, to) / 2, radius);
}
