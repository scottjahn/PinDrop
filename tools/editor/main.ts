import type { LevelReport } from '../../src/levels/checkLevel.ts';
import { readLevels, writeLevels } from '../../src/levels/levelFile.ts';
import { toBoard } from '../../src/render/viewport.ts';
import type { Colour, Level, Pile, Point } from '../../src/sim/level.ts';
import { Round } from '../../src/sim/round.ts';
import { loadPhysics, Simulation } from '../../src/sim/simulation.ts';
import { DEFAULT_TUNING } from '../../src/sim/tuning.ts';
import { find } from '../../src/ui/dom.ts';
import { Stage } from '../../src/ui/stage.ts';
import {
  addItem, copyItem, findItem, freeId, type Item, type Kind, mirror, move, newLevel, pointsOf, removeItem, rotate,
  sameItem, snap, splitLongest, withCup, withPile, withPoints,
} from './edit.ts';
import { drawOverlay } from './overlay.ts';

interface Snapshot {
  readonly levels: readonly Level[];
  readonly current: number;
}

const LEVELS_URL = `${import.meta.env.BASE_URL}__levels`;
const GRID = 0.1;
const FINE_GRID = 0.01;
/** How near the mouse must be to grab a point or a line, in CSS pixels. */
const GRAB = 11;
/** Wait for a pause in the editing before checking the level again. */
const CHECK_DELAY_MS = 250;

const button = (id: string): HTMLButtonElement => find(id, HTMLButtonElement);
const overlay = find('overlay', HTMLCanvasElement);
const message = find('message', HTMLElement);
const playState = find('play-state', HTMLElement);
const reportBox = find('report', HTMLElement);

await loadPhysics();
const stage = new Stage();

const opened = await fetch(LEVELS_URL);
let fileVersion = opened.headers.get('ETag') ?? '';
let state: Snapshot = { levels: readLevels(await opened.text()), current: 0 };
let savedText = writeLevels(state.levels);
let undoStack: Snapshot[] = [];
let redoStack: Snapshot[] = [];
/** Changes in a row with the same key count as one step for undo. */
let lastKey: string | undefined;
let selected: Item | undefined;
let round: Round | undefined;
let solutionLeft: number[] = [];
let report: LevelReport | undefined;

const level = (): Level => state.levels[state.current]!;

// --- Changing things ---------------------------------------------------------------------------

function commit(next: Snapshot, key?: string): void {
  if (key === undefined || key !== lastKey) undoStack.push(state);
  lastKey = key;
  redoStack = [];
  show(next);
}

function changeLevel(next: Level, key?: string): void {
  commit({ ...state, levels: state.levels.with(state.current, next) }, key);
}

function show(next: Snapshot): void {
  state = next;
  if (selected && pointsOf(level(), selected).length === 0) selected = undefined;
  stopPlaying();
  refresh();
  queueCheck();
}

function travel(from: Snapshot[], to: Snapshot[]): void {
  const next = from.pop();
  if (!next) return;
  to.push(state);
  lastKey = undefined;
  show(next);
}

const undo = (): void => travel(undoStack, redoStack);
const redo = (): void => travel(redoStack, undoStack);

function select(item: Item | undefined): void {
  selected = item;
  lastKey = undefined;
  refresh();
}

function openLevel(index: number): void {
  selected = undefined;
  lastKey = undefined;
  show({ ...state, current: index });
}

function changePoints(change: (points: readonly Point[]) => readonly Point[], key?: string): void {
  if (selected) changeLevel(withPoints(level(), selected, change(pointsOf(level(), selected))), key);
}

function addKind(kind: Kind): void {
  const added = addItem(level(), kind);
  changeLevel(added.level);
  select(added.item);
}

function copySelected(change: (points: readonly Point[]) => readonly Point[]): void {
  if (!selected || selected.kind === 'cup') return;
  const copied = copyItem(level(), selected, change);
  changeLevel(copied.level);
  select(copied.item);
}

function removeSelected(): void {
  if (!selected || (selected.kind === 'cup' && level().cups.length === 1)) return;
  const next = removeItem(level(), selected);
  selected = undefined;
  changeLevel(next);
}

function canTurn(kind: Kind): boolean {
  return kind !== 'pile' && kind !== 'bomb' && kind !== 'bumper';
}

function rotateSelected(degrees: number): void {
  // Balls always start on a level floor.
  if (selected && canTurn(selected.kind)) changePoints((points) => rotate(points, degrees), 'rotate');
}

// --- Playing -----------------------------------------------------------------------------------

function play(solution: readonly number[] = []): void {
  round = new Round(level(), DEFAULT_TUNING);
  solutionLeft = [...solution];
  document.body.dataset.mode = 'play';
  button('play').textContent = 'Stop';
  stage.play({
    sim: round.sim,
    markedBall: -1,
    get acceptsPulls() {
      return round?.outcome === 'playing' && solution.length === 0;
    },
    pull: (pin) => round?.pull(pin) ?? false,
    step: () => {
      if (round?.settled && solutionLeft.length > 0) round.pull(solutionLeft.shift()!);
      round?.step();
    },
    afterFrame: showPlayState,
  });
}

function showPlayState(): void {
  if (!round) return;
  const endings = {
    playing: 'Playing', won: 'Won', grey: 'Lost: a grey ball got in', wrong: 'Lost: a ball got in the wrong cup',
    short: 'Lost: too few balls',
  };
  const counts = round.level.cups.map(({ target }, i) => `${round!.inCups[i]} of ${target}`);
  const text = `${endings[round.outcome]} · ${counts.join(' and ')} in the ${counts.length > 1 ? 'cups' : 'cup'}`;
  if (playState.textContent !== text) playState.textContent = text;
}

/** Goes back to editing, with the balls where they start. */
function stopPlaying(): void {
  round = undefined;
  document.body.dataset.mode = 'edit';
  button('play').textContent = 'Play';
  playState.textContent = '';
  let sim: Simulation;
  try {
    sim = new Simulation(level(), DEFAULT_TUNING);
  } catch {
    // Halfway through a change, such as a pile that is too narrow. Keep the last picture; the
    // report says what is wrong.
    return;
  }
  stage.play({
    sim,
    markedBall: -1,
    acceptsPulls: false,
    pull: () => false,
    step: () => {},
    afterFrame: () => drawOverlay(overlay, stage.view, level(), selected),
  });
}

// --- Checking ----------------------------------------------------------------------------------

const solver = new Worker(new URL('./solverWorker.ts', import.meta.url), { type: 'module' });
let checkTimer: ReturnType<typeof setTimeout> | undefined;
let checking: Level | undefined;

function queueCheck(): void {
  report = undefined;
  showReport();
  clearTimeout(checkTimer);
  checkTimer = setTimeout(check, CHECK_DELAY_MS);
}

function check(): void {
  // One at a time. When it finishes, it starts again if the level has changed since.
  if (checking) return;
  checking = level();
  solver.postMessage(checking);
}

solver.addEventListener('message', ({ data }: MessageEvent<LevelReport>) => {
  const current = checking === level();
  checking = undefined;
  if (!current) return check();
  report = data;
  showReport();
});

function showReport(): void {
  const shortest = report?.solution?.shortest;
  button('play-solution').disabled = !shortest;
  if (!report) {
    reportBox.dataset.state = 'checking';
    reportBox.textContent = 'Checking…';
    return;
  }
  const lines = [...report.problems];
  if (report.solution && shortest) {
    const { wins, endings } = report.solution;
    lines.push(
      `${wins.length} of ${endings.length} orders win.`,
      `Shortest: pin ${shortest.pulled.map((pin) => pin + 1).join(', then ')}.`,
    );
  }
  reportBox.dataset.state = report.problems.length > 0 ? 'bad' : 'good';
  reportBox.replaceChildren(
    ...lines.map((text) => {
      const line = document.createElement('p');
      line.textContent = text;
      return line;
    }),
  );
}

// --- Panels ------------------------------------------------------------------------------------

interface Field {
  readonly element: HTMLElement;
  /** Puts the current value in, unless the person is typing there. */
  refresh(): void;
}

function input(type: string, read: () => string | boolean, write: (input: HTMLInputElement) => void): Field & { element: HTMLInputElement } {
  const element = document.createElement('input');
  element.type = type;
  if (type === 'number') element.step = String(GRID);
  element.addEventListener('input', () => {
    if (type !== 'number' || Number.isFinite(element.valueAsNumber)) write(element);
  });
  element.addEventListener('blur', () => {
    lastKey = undefined;
    refresh();
  });
  return {
    element,
    refresh() {
      const value = read();
      if (typeof value === 'boolean') element.checked = value;
      else if (document.activeElement !== element) element.value = value;
    },
  };
}

function choice(options: Readonly<Record<string, string>>, read: () => string, write: (value: string) => void): Field {
  const element = document.createElement('select');
  element.append(...Object.entries(options).map(([value, label]) => new Option(label, value)));
  element.addEventListener('change', () => write(element.value));
  return { element, refresh: () => void (element.value = read()) };
}

function labelled(label: string, field: Field): Field {
  const element = document.createElement('label');
  element.append(label, field.element);
  return { ...field, element };
}

const levelFields: Field[] = [
  labelled('Name', input('text', () => level().name, ({ value }) => rename(value))),
  labelled('Hint', input('text', () => level().hint ?? '', ({ value }) => changeLevel({ ...level(), hint: value.trim() ? value : undefined }, 'hint'))),
  labelled('Cannot lose', input('checkbox', () => level().cannotLose === true, ({ checked }) => changeLevel({ ...level(), cannotLose: checked || undefined }))),
];
find('level-fields', HTMLElement).append(...levelFields.map(({ element }) => element));

/** A level that has never been saved takes its id from its name. After that the id stays. */
function rename(name: string): void {
  const isSaved = readLevels(savedText).some(({ id }) => id === level().id);
  const others = state.levels.filter((_, i) => i !== state.current);
  changeLevel({ ...level(), name, id: isSaved ? level().id : freeId(name, others) }, 'name');
}

let itemFields: Field[] = [];
let shownItem: Item | undefined;
let shownPoints = 0;

function buildItemPanel(): void {
  const item = selected;
  const buttons = find('item-buttons', HTMLElement);
  buttons.replaceChildren();
  itemFields = [];
  if (item) {
    const points = pointsOf(level(), item);
    itemFields = points.map((_, i) => pointRow(item, i, (item.kind === 'wall' || item.kind === 'lava') && points.length > 2));
    if (item.kind === 'pile') {
      const pile = (): Level['piles'][number] => level().piles[item.index]!;
      itemFields.push(
        labelled('Balls', input('number', () => String(pile().count), ({ valueAsNumber }) => changeLevel(withPile(level(), item.index, { count: Math.min(200, Math.max(1, Math.round(valueAsNumber))) }), 'count'))),
        labelled('Colour', choice(
          { mixed: 'Mixed', grey: 'Grey', red: 'Red', blue: 'Blue' },
          () => (pile().grey ? 'grey' : (pile().colour ?? 'mixed')),
          (value) => changeLevel(withPile(level(), item.index, pileColour(value))),
        )),
      );
    }
    if (item.kind === 'cup') {
      itemFields.push(
        labelled('Target', input('number', () => String(level().cups[item.index]!.target), ({ valueAsNumber }) => changeLevel(withCup(level(), item.index, { target: Math.max(1, Math.round(valueAsNumber)) }), 'target'))),
        labelled('Takes', choice(
          { any: 'Any colour', red: 'Red', blue: 'Blue' },
          () => level().cups[item.index]!.colour ?? 'any',
          (value) => changeLevel(withCup(level(), item.index, { colour: value === 'any' ? undefined : (value as Colour) })),
        )),
      );
    }
    const add = (label: string, onClick: () => void): void => {
      const element = document.createElement('button');
      element.type = 'button';
      element.textContent = label;
      element.addEventListener('click', onClick);
      buttons.append(element);
    };
    if (item.kind === 'wall' || item.kind === 'lava') add('Add point', () => changePoints(splitLongest));
    if (canTurn(item.kind)) {
      add('Rotate left', () => rotateSelected(-5));
      add('Rotate right', () => rotateSelected(5));
    }
    add('Mirror', () => changePoints(mirror));
    if (item.kind !== 'cup') {
      add('Mirrored copy', () => copySelected(mirror));
      add('Copy', () => copySelected((all) => move(all, 0.5, 0.5)));
    }
    if (item.kind !== 'cup' || level().cups.length > 1) add('Delete', removeSelected);
  }
  find('item-fields', HTMLElement).replaceChildren(...itemFields.map(({ element }) => element));
}

function pileColour(value: string): Partial<Pile> {
  if (value === 'grey') return { grey: true, colour: undefined };
  return { grey: undefined, colour: value === 'red' || value === 'blue' ? value : undefined };
}

function pointRow(item: Item, index: number, canRemove: boolean): Field {
  const names = {
    pin: ['Tip', 'Ring'], pile: ['Left', 'Right'], bomb: ['Middle'], bumper: ['Middle'],
    platform: ['One end', 'Other end', 'Moves to'], portal: ['One end', 'Other end'], wall: [], lava: [], cup: [],
  }[item.kind];
  const name = names[index] ?? `Point ${index + 1}`;
  const element = document.createElement('div');
  element.className = 'point';
  const axes = ([0, 1] as const).map((axis) => {
    const field = input(
      'number',
      () => String(pointsOf(level(), item)[index]?.[axis] ?? 0),
      ({ valueAsNumber }) => {
        const point = pointsOf(level(), item)[index]!;
        const next: Point = axis === 0 ? [valueAsNumber, point[1]] : [point[0], valueAsNumber];
        changePoints((points) => points.with(index, next), `point ${index} ${axis}`);
      },
    );
    field.element.setAttribute('aria-label', `${name} ${axis === 0 ? 'across' : 'down'}`);
    return field;
  });
  element.append(name, ...axes.map((axis) => axis.element));
  if (canRemove) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove point ${index + 1}`);
    remove.addEventListener('click', () => changePoints((points) => points.toSpliced(index, 1)));
    element.append(remove);
  }
  return { element, refresh: () => axes.forEach((axis) => axis.refresh()) };
}

function refresh(): void {
  const points = selected ? pointsOf(level(), selected).length : 0;
  if (!sameItem(selected, shownItem) || points !== shownPoints) {
    shownItem = selected;
    shownPoints = points;
    buildItemPanel();
  }
  const titles = {
    wall: 'Wall', lava: 'Lava', pin: 'Pin', pile: 'Balls', bomb: 'Bomb', cup: 'Cup', bumper: 'Bumper',
    platform: 'Platform', portal: 'Portal',
  };
  find('item-title', HTMLElement).textContent = selected
    ? `${titles[selected.kind]} ${selected.index + 1}`
    : 'Nothing selected';
  for (const field of [...levelFields, ...itemFields]) field.refresh();

  find('levels', HTMLOListElement).replaceChildren(
    ...state.levels.map(({ name }, i) => {
      const row = document.createElement('li');
      const open = document.createElement('button');
      open.type = 'button';
      open.textContent = `${i + 1}. ${name}`;
      if (i === state.current) open.setAttribute('aria-current', 'true');
      open.addEventListener('click', () => openLevel(i));
      row.append(open);
      return row;
    }),
  );
  button('undo').disabled = undoStack.length === 0;
  button('redo').disabled = redoStack.length === 0;
  button('add-cup').disabled = level().cups.length > 1;
  button('delete-level').disabled = state.levels.length === 1;
  button('earlier').disabled = state.current === 0;
  button('later').disabled = state.current === state.levels.length - 1;
  button('save').disabled = !hasChanges();
}

function hasChanges(): boolean {
  return writeLevels(state.levels) !== savedText;
}

// --- Levels and saving -------------------------------------------------------------------------

function insertLevel(added: Level): void {
  const at = state.current + 1;
  selected = undefined;
  commit({ levels: state.levels.toSpliced(at, 0, added), current: at });
}

function moveLevel(by: number): void {
  const to = state.current + by;
  if (to < 0 || to >= state.levels.length) return;
  commit({ levels: state.levels.toSpliced(state.current, 1).toSpliced(to, 0, level()), current: to });
}

async function save(): Promise<void> {
  const text = writeLevels(state.levels);
  message.textContent = 'Saving…';
  try {
    readLevels(text);
    const response = await fetch(LEVELS_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'If-Match': fileVersion },
      body: text,
    });
    if (!response.ok) throw new Error(await response.text());
    fileVersion = response.headers.get('ETag') ?? '';
    savedText = text;
    message.textContent = 'Saved to src/levels/levels.json. Commit and push it to play it on your phone.';
  } catch (error) {
    message.textContent = `Not saved. ${error instanceof Error ? error.message : String(error)}`;
  }
  refresh();
}

// --- Mouse and keys ----------------------------------------------------------------------------

function spotUnder({ offsetX, offsetY }: MouseEvent): Point {
  return toBoard(stage.view, offsetX * devicePixelRatio, offsetY * devicePixelRatio);
}

let drags = 0;

overlay.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  (document.activeElement as HTMLElement | null)?.blur();
  const start = spotUnder(event);
  const reach = (GRAB * devicePixelRatio) / stage.view.scale;

  // The selected item's points come first, so that they can be reached under other things.
  const point = selected
    ? pointsOf(level(), selected).findIndex(([x, y]) => Math.hypot(x - start[0], y - start[1]) <= reach)
    : -1;
  if (point === -1) {
    const item = findItem(level(), start, Math.max(reach, 0.2));
    if (!sameItem(item, selected)) select(item);
  }
  if (!selected) return;

  const item = selected;
  const original = pointsOf(level(), item);
  const key = `drag ${++drags}`;
  overlay.setPointerCapture(event.pointerId);

  const onMove = (moved: PointerEvent): void => {
    const [x, y] = spotUnder(moved);
    const step = moved.altKey ? FINE_GRID : GRID;
    const next =
      point === -1
        ? move(original, snap(x - start[0], step), snap(y - start[1], step))
        : original.with(point, [snap(x, step), snap(y, step)]);
    const now = pointsOf(level(), item);
    if (next.some(([nx, ny], i) => nx !== now[i]?.[0] || ny !== now[i]?.[1])) {
      changeLevel(withPoints(level(), item, next), key);
    }
  };
  const onEnd = (): void => {
    lastKey = undefined;
    overlay.removeEventListener('pointermove', onMove);
    overlay.removeEventListener('pointerup', onEnd);
    overlay.removeEventListener('pointercancel', onEnd);
  };
  overlay.addEventListener('pointermove', onMove);
  overlay.addEventListener('pointerup', onEnd);
  overlay.addEventListener('pointercancel', onEnd);
});

const NUDGES: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

addEventListener('keydown', (event) => {
  const command = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (command && key === 's') {
    event.preventDefault();
    return void save();
  }
  // Everything else would get in the way of typing, or of pressing a button with Space.
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLButtonElement) return;

  const nudge = NUDGES[event.key];
  const step = event.shiftKey ? GRID * 5 : GRID;
  if (command && (key === 'y' || (key === 'z' && event.shiftKey))) redo();
  else if (command && key === 'z') undo();
  else if (command && key === 'd') copySelected((points) => move(points, 0.5, 0.5));
  else if (command) return;
  else if (nudge) changePoints((points) => move(points, nudge[0] * step, nudge[1] * step), 'nudge');
  else if (key === '[') rotateSelected(-5);
  else if (key === ']') rotateSelected(5);
  else if (key === 'm') changePoints(mirror);
  else if (key === 'delete' || key === 'backspace') removeSelected();
  else if (key === ' ') togglePlay();
  else return;
  event.preventDefault();
});

function togglePlay(): void {
  if (round) stopPlaying();
  else play();
}

button('play').addEventListener('click', togglePlay);
button('play-solution').addEventListener('click', () => play(report?.solution?.shortest?.pulled));
button('undo').addEventListener('click', undo);
button('redo').addEventListener('click', redo);
for (const kind of ['wall', 'pin', 'pile', 'lava', 'bomb', 'bumper', 'platform', 'portal', 'cup'] as const) {
  button(`add-${kind}`).addEventListener('click', () => addKind(kind));
}
button('new').addEventListener('click', () => insertLevel(newLevel(state.levels)));
button('copy-level').addEventListener('click', () => {
  const name = `${level().name} copy`;
  insertLevel({ ...level(), name, id: freeId(name, state.levels) });
});
button('delete-level').addEventListener('click', () => {
  selected = undefined;
  const levels = state.levels.toSpliced(state.current, 1);
  commit({ levels, current: Math.min(state.current, levels.length - 1) });
});
button('earlier').addEventListener('click', () => moveLevel(-1));
button('later').addEventListener('click', () => moveLevel(1));
button('save').addEventListener('click', () => void save());

addEventListener('beforeunload', (event) => {
  if (hasChanges()) event.preventDefault();
});

show(state);
