// Plays every pull order of every level and lists how each one ends.
// Run `npm run orders`, or `npm run orders 5` for level 5 only.
import { LEVELS } from '../src/levels/levels.ts';
import { playEveryOrder } from '../src/levels/orders.ts';
import { loadPhysics } from '../src/sim/simulation.ts';

await loadPhysics();
const only = Number(process.argv[2]);
LEVELS.forEach((level, i) => {
  if (only && only !== i + 1) return;
  const balls = level.piles.reduce((sum, pile) => sum + pile.count, 0);
  console.log(`${i + 1}. ${level.name}: ${level.target} of ${balls} balls`);
  for (const { pulled, outcome, inCup, ticks } of playEveryOrder(level)) {
    console.log(
      `   pins ${pulled.join(' ').padEnd(8)} ${outcome.padEnd(8)} ${String(inCup).padStart(2)} in cup, ${(ticks / 60).toFixed(1)} s`,
    );
  }
});
