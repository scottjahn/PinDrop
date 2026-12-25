export function find<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`index.html is missing #${id}`);
  return element;
}

export type Screen = 'game' | 'test';

/** Shows the parts of the page that belong to a screen, and hides the others. */
export function showScreen(screen: Screen): void {
  document.body.dataset.screen = screen;
}
