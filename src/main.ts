import './style.css';
import { LEVELS } from './levels/levels.ts';
import { loadPhysics } from './sim/simulation.ts';
import { find } from './ui/dom.ts';
import { Game } from './ui/game.ts';
import { Playground } from './ui/playground.ts';
import { startPwa } from './ui/pwa.ts';
import { Stage } from './ui/stage.ts';

const status = find('status', HTMLElement);
find('build', HTMLElement).textContent = BUILD_ID;

try {
  await loadPhysics();
  const stage = new Stage();
  const game = new Game(stage);
  const playground = new Playground(stage);

  /** The address ends in #test for the physics test, or a level number such as #3. */
  const openFromAddress = (): void => {
    if (location.hash === '#test') return playground.open();
    const level = Number(location.hash.slice(1));
    game.open(Number.isInteger(level) && level >= 1 && level <= LEVELS.length ? level - 1 : 0);
  };
  openFromAddress();
  addEventListener('hashchange', openFromAddress);

  status.textContent = '';
  startPwa(status, find('update', HTMLButtonElement));
} catch (error) {
  console.error(error);
  status.textContent = 'The game could not start. Please update your browser.';
}
