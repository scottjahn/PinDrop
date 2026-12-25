/** How the physics feels. The same for every level. */
export interface Tuning {
  /** Board units per second, per second. */
  gravity: number;
  ballRadius: number;
  /** 0 is a dead stop, 1 is a perfect bounce. */
  bounce: number;
  friction: number;
  /** Board units per second. */
  pinSpeed: number;
}

export const DEFAULT_TUNING: Readonly<Tuning> = {
  gravity: 26,
  ballRadius: 0.22,
  bounce: 0.25,
  friction: 0.15,
  pinSpeed: 22,
};
