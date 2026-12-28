import './style.css';
import { LEVELS } from './levels/levels.ts';
import { loadPhysics } from './sim/simulation.ts';
import { find } from './ui/dom.ts';
import { Game } from './ui/game.ts';
import { Menus, wantsLessMotion } from './ui/menus.ts';
import { Playground } from './ui/playground.ts';
import { startPwa } from './ui/pwa.ts';
import { Router } from './ui/router.ts';
import { deviceStorage, Save } from './ui/save.ts';
import { Stage } from './ui/stage.ts';

const status = find('status', HTMLElement);
find('build', HTMLElement).textContent = BUILD_ID;

try {
  await loadPhysics();
  const save = new Save(deviceStorage());
  const stage = new Stage();
  const game = new Game({ stage, save, leaveFor: (address) => router.swap(address) });
  const playground = new Playground(stage);

  const applySettings = (): void => {
    stage.lessMotion = wantsLessMotion(save);
    document.body.classList.toggle('less-motion', stage.lessMotion);
  };
  const menus = new Menus({ save, back: () => router.back(), onSettings: applySettings });
  applySettings();
  addEventListener('storage', () => {
    save.refresh();
    menus.refresh();
    applySettings();
  });

  const router = new Router((address) => {
    game.close();
    const level = Number(address);
    if (address === 'test') playground.open();
    else if (Number.isInteger(level) && level >= 1 && level <= LEVELS.length) game.open(level - 1);
    else {
      stage.pause();
      menus.open(address === 'levels' || address === 'settings' ? address : 'home');
    }
  });
  router.start();

  status.textContent = '';
  startPwa(status, find('update', HTMLButtonElement));
} catch (error) {
  console.error(error);
  document.body.dataset.screen = 'loading';
  status.textContent = 'The game could not start. Please update your browser.';
}
