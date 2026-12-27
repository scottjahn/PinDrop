// Checks levels by playing them every possible way, and fails if one has a problem.
//   npm run levels             a line for each level
//   npm run levels -- 5        how every pull order of level 5 ends
//   npm run levels -- my.json  another level file
import { readFileSync } from 'node:fs';
import { checkLevel } from '../src/levels/checkLevel.ts';
import { readLevels } from '../src/levels/levelFile.ts';
import { loadPhysics } from '../src/sim/simulation.ts';

const args = process.argv.slice(2);
const file = args.find((arg) => arg.endsWith('.json')) ?? new URL('../src/levels/levels.json', import.meta.url);
const only = Number(args.find((arg) => /^\d+$/.test(arg)));

try {
  const levels = readLevels(readFileSync(file, 'utf8'));
  await loadPhysics();
  levels.forEach((level, i) => {
    if (only && only !== i + 1) return;
    const { problems, solution } = checkLevel(level);
    const orders = solution
      ? `${solution.wins.length} of ${solution.endings.length} orders win, shortest: ${solution.shortest?.pulled.map((pin) => pin + 1).join(', ') ?? 'none'}`
      : 'not played';
    console.log(`${problems.length === 0 ? 'ok  ' : 'BAD '} ${i + 1}. ${level.name}: ${orders}`);
    for (const problem of problems) console.log(`       ${problem}`);
    if (problems.length > 0) process.exitCode = 1;
    if (!only) return;
    for (const { pulled, outcome, inCups, ticks } of solution?.endings ?? []) {
      const pins = pulled.map((pin) => pin + 1).join(' ');
      console.log(`       pins ${pins.padEnd(8)} ${outcome.padEnd(8)} ${inCups.join(" + ").padStart(2)} in cup, ${(ticks / 60).toFixed(1)} s`);
    }
  });
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
