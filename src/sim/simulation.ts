import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import { BOARD } from './board.ts';
import { distance, gapBetweenLines, gapToPath } from './geometry.ts';
import {
  BLAST_RADIUS, BOMB_RADIUS, BUMPER_RADIUS, CUP_RADIUS, LAVA_RADIUS, type Layout, layOutPile, type Pile, PIN_RADIUS,
  type PinSpec, PLATFORM_RADIUS, type Point, PORTAL_RADIUS, RING_RADIUS, WALL_RADIUS,
} from './level.ts';
import type { Tuning } from './tuning.ts';

export const TICKS_PER_SECOND = 60;

/** Ticks a pin takes to reach full speed, so that it does not jerk the balls. */
const PIN_RAMP_TICKS = 5;

/** Ticks a platform takes to reach its other place. */
const SHIFT_TICKS = 18;

/** Above 1, so balls leave a bumper faster than they came. */
const BUMPER_BOUNCE = 1.25;
/** Ticks before the same bumper lights up again. */
const BUMP_PAUSE = 6;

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
  readonly kind: 'blast' | 'burn' | 'bump' | 'warp';
  readonly at: Point;
  readonly tick: number;
}

interface PlatformBody {
  readonly body: RAPIER.RigidBody;
  readonly centre: Point;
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
  /** Where the platforms are, from 0 at their first place to 1 at their other one. */
  shift = 0;
  previousShift = 0;
  tick = 0;

  readonly #world: RAPIER.World;
  readonly #bodies: RAPIER.RigidBody[];
  readonly #pinBodies: PinBody[];
  readonly #platformBodies: PlatformBody[];
  /** Whether the platforms are at their other place, or on the way there. */
  #shifted = false;
  #shiftTicks = 0;
  /** For each piece, 1 while it is in a portal it came out of, so that it does not go back in. */
  readonly #arrived: Uint8Array;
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
      this.#platformBodies = source.#platformBodies.map((platform) => ({
        ...platform,
        body: world.getRigidBody(platform.body.handle),
      }));
      this.pins = source.pins.map((pin) => ({ ...pin }));
      this.positions = source.positions.slice();
      this.previousPositions = source.previousPositions.slice();
      this.pieces = source.pieces.slice();
      this.out = source.out.slice();
      this.effects.push(...source.effects);
      this.shift = source.shift;
      this.previousShift = source.previousShift;
      this.#shifted = source.#shifted;
      this.#shiftTicks = source.#shiftTicks;
      this.#arrived = source.#arrived.slice();
      this.tick = source.tick;
      return;
    }

    this.#world = new RAPIER.World({ x: 0, y: tuning.gravity });
    this.#world.timestep = 1 / TICKS_PER_SECOND;

    for (const wall of layout.walls) this.#addLine(wall, WALL_RADIUS);
    for (const { outline } of layout.cups) this.#addLine(outline, CUP_RADIUS);
    for (const [x, y] of layout.bumpers ?? []) {
      this.#world.createCollider(
        RAPIER.ColliderDesc.ball(BUMPER_RADIUS)
          .setTranslation(x, y)
          .setFriction(this.tuning.friction)
          .setRestitution(BUMPER_BOUNCE)
          .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max),
      );
    }

    this.pins = layout.pins.map(({ tip, handle }) => {
      const length = distance(tip, handle);
      const direction = [(handle[0] - tip[0]) / length, (handle[1] - tip[1]) / length] as const;
      return { tip, handle, length, direction, pulled: false, travel: 0, previousTravel: 0 };
    });
    this.#pinBodies = this.pins.map(({ tip, handle }) => ({
      ...this.#addMovingRod(tip, handle, PIN_RADIUS),
      speed: 0,
      removed: false,
    }));
    this.#platformBodies = (layout.platforms ?? []).map(({ ends }) => this.#addMovingRod(...ends, PLATFORM_RADIUS));

    const pieces = [
      ...layout.piles.flatMap((pile) =>
        layOutPile(pile, tuning.ballRadius).map((at) => ({ at, piece: pieceOf(pile), radius: tuning.ballRadius })),
      ),
      ...(layout.bombs ?? []).map((at) => ({ at, piece: PIECE.bomb, radius: BOMB_RADIUS })),
    ];
    this.pieces = Uint8Array.from(pieces, ({ piece }) => piece);
    this.out = new Uint8Array(pieces.length);
    this.#arrived = new Uint8Array(pieces.length);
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
    this.#shifted = !this.#shifted;
    return true;
  }

  step(): void {
    this.previousPositions.set(this.positions);
    this.#slidePins();
    this.#shiftPlatforms();
    this.#world.step();
    this.#readPositions();
    this.tick++;
    this.#removeStrays();
    this.#warp();
    this.#bump();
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

  /** How far a piece has turned, in radians. Only for drawing: it plays no part in the rules. */
  angleOf(piece: number): number {
    return this.#bodies[piece]!.rotation();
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

  #shiftPlatforms(): void {
    this.previousShift = this.shift;
    const goal = this.#shifted ? SHIFT_TICKS : 0;
    if (this.#shiftTicks === goal || this.#platformBodies.length === 0) return;
    this.#shiftTicks += Math.sign(goal - this.#shiftTicks);
    // Starts and stops gently.
    const part = this.#shiftTicks / SHIFT_TICKS;
    this.shift = part * part * (3 - 2 * part);
    this.#platformBodies.forEach(({ body, centre }, i) => {
      const [x, y] = this.layout.platforms![i]!.shift;
      body.setNextKinematicTranslation({ x: centre[0] + x * this.shift, y: centre[1] + y * this.shift });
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

  /** Moves whatever has gone into one end of a portal to the same spot in the other end. */
  #warp(): void {
    const { portals } = this.layout;
    if (!portals?.length) return;
    for (let i = 0; i < this.out.length; i++) {
      if (this.out[i]) continue;
      const at = this.#at(i);
      const pair = portals.find((ends) => ends.some((end) => distance(at, end) < PORTAL_RADIUS));
      if (!pair) this.#arrived[i] = 0;
      if (!pair || this.#arrived[i]) continue;
      const [from, to] = distance(at, pair[0]) < PORTAL_RADIUS ? pair : [pair[1], pair[0]];
      const [x, y] = [to[0] - from[0], to[1] - from[1]];
      this.#arrived[i] = 1;
      this.#bodies[i]!.setTranslation({ x: at[0] + x, y: at[1] + y }, true);
      for (const list of [this.positions, this.previousPositions]) {
        list[i * 2]! += x;
        list[i * 2 + 1]! += y;
      }
      this.effects.push({ kind: 'warp', at: to, tick: this.tick });
    }
  }

  /** The bounce itself is up to the physics. This only notes it, so that it can be shown. */
  #bump(): void {
    const reach = this.tuning.ballRadius + BUMPER_RADIUS + 0.05;
    for (const bumper of this.layout.bumpers ?? []) {
      const last = this.effects.findLast(({ at }) => at === bumper);
      if (last && this.tick - last.tick < BUMP_PAUSE) continue;
      const hit = this.out.some((out, i) => !out && distance(this.#at(i), bumper) < reach);
      if (hit) this.effects.push({ kind: 'bump', at: bumper, tick: this.tick });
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

  #addMovingRod(from: Point, to: Point, radius: number): { body: RAPIER.RigidBody; centre: Point } {
    const centre = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2] as const;
    const body = this.#world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...centre).setRotation(angle(from, to)),
    );
    this.#world.createCollider(this.#surface(rod(from, to, radius)), body);
    return { body, centre };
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
