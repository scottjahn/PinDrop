import { DEFAULT_TUNING, type Tuning } from '../sim/tuning.ts';

export interface TestSettings extends Tuning {
  ballCount: number;
}

export const DEFAULT_SETTINGS: Readonly<TestSettings> = { ballCount: 200, ...DEFAULT_TUNING };

const SLIDERS: readonly { key: keyof TestSettings; label: string; min: number; max: number; step: number }[] = [
  { key: 'ballCount', label: 'Balls', min: 20, max: 300, step: 10 },
  { key: 'ballRadius', label: 'Ball size', min: 0.14, max: 0.28, step: 0.01 },
  { key: 'gravity', label: 'Gravity', min: 8, max: 60, step: 1 },
  { key: 'bounce', label: 'Bounce', min: 0, max: 0.9, step: 0.05 },
  { key: 'friction', label: 'Friction', min: 0, max: 1, step: 0.05 },
  { key: 'pinSpeed', label: 'Pin speed', min: 4, max: 60, step: 1 },
];

/** Fills `panel` with a slider for each setting, and calls `onChange` when one moves. */
export function buildTuningPanel(panel: HTMLElement, onChange: (settings: TestSettings) => void): void {
  const settings: TestSettings = { ...DEFAULT_SETTINGS };

  const rows = SLIDERS.map(({ key, label, min, max, step }) => {
    const row = document.createElement('label');
    const name = document.createElement('span');
    const slider = document.createElement('input');
    const value = document.createElement('output');
    name.textContent = label;
    slider.type = 'range';
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    const show = (): void => {
      slider.value = String(settings[key]);
      value.textContent = String(settings[key]);
    };
    slider.addEventListener('input', () => {
      settings[key] = Number(slider.value);
      show();
      onChange({ ...settings });
    });
    show();
    row.append(name, slider, value);
    return { row, show };
  });

  const reset = button('Reset', () => {
    Object.assign(settings, DEFAULT_SETTINGS);
    for (const { show } of rows) show();
    onChange({ ...settings });
  });
  const copy = button('Copy', () => {
    navigator.clipboard.writeText(JSON.stringify(settings)).then(
      () => (copy.textContent = 'Copied'),
      () => (copy.textContent = 'Failed'),
    );
    setTimeout(() => (copy.textContent = 'Copy'), 1500);
  });

  const buttons = document.createElement('div');
  buttons.append(reset, copy);
  panel.prepend(...rows.map(({ row }) => row), buttons);
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  element.addEventListener('click', onClick);
  return element;
}
