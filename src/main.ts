import './style.css';
import { drawPlaceholder } from './render/placeholder';
import { fitBoard } from './render/viewport';
import { startPwa } from './ui/pwa';

function find<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`index.html is missing #${id}`);
  return element;
}

const stage = find('stage', HTMLElement);
const canvas = find('board', HTMLCanvasElement);
const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('This browser cannot draw the game');

new ResizeObserver(() => {
  // Match the screen's real pixels so that edges stay sharp.
  canvas.width = Math.round(stage.clientWidth * devicePixelRatio);
  canvas.height = Math.round(stage.clientHeight * devicePixelRatio);
  drawPlaceholder(ctx, fitBoard(canvas.width, canvas.height));
}).observe(stage);

find('build', HTMLElement).textContent = `Build ${BUILD_ID}`;
startPwa(find('status', HTMLElement), find('update', HTMLButtonElement));
