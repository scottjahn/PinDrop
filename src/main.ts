import './style.css';
import { loadPhysics } from './sim/simulation.ts';
import { find } from './ui/dom.ts';
import { startPlayground } from './ui/playground.ts';
import { startPwa } from './ui/pwa.ts';

const status = find('status', HTMLElement);
find('build', HTMLElement).textContent = `Build ${BUILD_ID}`;

try {
  await loadPhysics();
  startPlayground();
  status.textContent = '';
  startPwa(status, find('update', HTMLButtonElement));
} catch (error) {
  console.error(error);
  status.textContent = 'The game could not start. Please update your browser.';
}
