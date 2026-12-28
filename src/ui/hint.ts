import type { Round } from '../sim/round.ts';
import { playOut } from '../sim/solver.ts';

/** How long to work before letting the browser draw a frame. */
const SLICE_MS = 8;

/** A pin to pull next, "hopeless" if no order can win any more, or "stopped" if it was called off. */
export type Hint = number | 'hopeless' | 'stopped';

/**
 * Looks for a way to win from where a round stands now. It works in small slices, so the game
 * keeps running smoothly meanwhile. The round itself is not changed.
 */
export async function findHint(round: Round, signal: AbortSignal): Promise<Hint> {
  let sliceEnd = performance.now() + SLICE_MS;
  // Leaving this loop early also frees whatever the search still holds.
  for (const ending of playOut(round.fork())) {
    if (ending?.outcome === 'won') return ending.pulled[0] ?? 'stopped';
    if (performance.now() < sliceEnd) continue;
    await new Promise((resolve) => setTimeout(resolve));
    if (signal.aborted) return 'stopped';
    sliceEnd = performance.now() + SLICE_MS;
  }
  return 'hopeless';
}
