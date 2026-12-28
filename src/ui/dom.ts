export function find<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`index.html is missing #${id}`);
  return element;
}

export type Screen = 'home' | 'levels' | 'settings' | 'game' | 'test';

/** Shows the parts of the page that belong to a screen, and hides the others. */
export function showScreen(screen: Screen): void {
  document.body.dataset.screen = screen;
}

export function isOn(screen: Screen): boolean {
  return document.body.dataset.screen === screen;
}

export function onClick(id: string, action: () => void): void {
  find(id, HTMLButtonElement).addEventListener('click', action);
}
