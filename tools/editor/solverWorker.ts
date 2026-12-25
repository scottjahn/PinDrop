// Checks levels away from the page, so that the editor stays quick.
import { checkLevel, type LevelReport } from '../../src/levels/checkLevel.ts';
import type { Level } from '../../src/sim/level.ts';
import { loadPhysics } from '../../src/sim/simulation.ts';

const ready = loadPhysics();

self.addEventListener('message', async ({ data }: MessageEvent<Level>) => {
  await ready;
  let report: LevelReport;
  try {
    report = checkLevel(data);
  } catch (error) {
    report = { problems: [`It could not be played: ${error instanceof Error ? error.message : String(error)}`] };
  }
  self.postMessage(report);
});
