const DIRECTIONS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Lets the arrow keys move between the buttons and links of a menu, to whichever is nearest. */
export function moveFocus(event: KeyboardEvent, menu: ParentNode): void {
  const direction = DIRECTIONS[event.key];
  if (!direction) return;
  const choices = [...menu.querySelectorAll<HTMLElement>('a[href], button, input')].filter(
    (element) => element.checkVisibility() && !element.matches(':disabled'),
  );
  const from = choices.find((element) => element === document.activeElement);
  if (!from) {
    (choices.find((element) => element.ariaCurrent) ?? choices[0])?.focus();
    event.preventDefault();
    return;
  }
  const [x, y] = middle(from);
  let nearest: HTMLElement | undefined;
  let best = Infinity;
  for (const element of choices) {
    const [toX, toY] = middle(element);
    const along = (toX - x) * direction[0] + (toY - y) * direction[1];
    const across = Math.abs((toX - x) * direction[1]) + Math.abs((toY - y) * direction[0]);
    // Being out of line counts for more than being far away.
    const cost = along + across * 3;
    if (along > 4 && cost < best) {
      best = cost;
      nearest = element;
    }
  }
  if (!nearest) return;
  nearest.focus();
  event.preventDefault();
}

function middle(element: HTMLElement): [number, number] {
  const { x, y, width, height } = element.getBoundingClientRect();
  return [x + width / 2, y + height / 2];
}
