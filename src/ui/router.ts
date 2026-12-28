/** The part of an address after the #, which says what is on the screen. Home is empty. */
export type Address = string;

interface Entry {
  /** The addresses the back button goes through, ending with this one. */
  readonly trail: readonly Address[];
}

/**
 * Moves between screens using the browser's own history, so the back button on a phone goes back
 * a screen instead of closing the game.
 */
export class Router {
  readonly #show: (address: Address) => void;

  constructor(show: (address: Address) => void) {
    this.#show = show;
  }

  /** Shows whatever the address asks for, and follows it from then on. */
  start(): void {
    const here = location.hash.slice(1);
    if (!this.#saved) {
      // Opened on some other screen, such as from a link: put home behind it, to go back to.
      this.#replace(['']);
      if (here) this.#push(['', here]);
    }
    addEventListener('popstate', () => {
      // An address typed in by hand has no trail yet.
      if (!this.#saved) this.#replace(['', location.hash.slice(1)]);
      this.#show(this.here);
    });
    document.addEventListener('click', this.#followLink);
    this.#show(this.here);
  }

  get here(): Address {
    return this.#trail.at(-1)!;
  }

  /** Opens a screen on top of this one. */
  open(address: Address): void {
    if (address === this.here) return;
    this.#push([...this.#trail, address]);
    this.#show(address);
  }

  /** Swaps this screen for another, so that going back does not return to it. */
  swap(address: Address): void {
    const behind = this.#trail.lastIndexOf(address, -2);
    if (behind !== -1) {
      history.go(behind - this.#trail.length + 1);
      return;
    }
    this.#replace([...this.#trail.slice(0, -1), address]);
    this.#show(address);
  }

  back(): void {
    if (this.#trail.length > 1) history.back();
    else this.swap('');
  }

  get #saved(): Entry | undefined {
    return (history.state as Entry | null)?.trail ? (history.state as Entry) : undefined;
  }

  get #trail(): readonly Address[] {
    return this.#saved?.trail ?? [''];
  }

  #push(trail: readonly Address[]): void {
    history.pushState({ trail } satisfies Entry, '', url(trail));
  }

  #replace(trail: readonly Address[]): void {
    history.replaceState({ trail } satisfies Entry, '', url(trail));
  }

  #followLink = (event: MouseEvent): void => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest('a[href^="#"]');
    if (!link) return;
    event.preventDefault();
    this.open(link.getAttribute('href')!.slice(1));
  };
}

function url(trail: readonly Address[]): string {
  const address = trail.at(-1);
  return location.pathname + location.search + (address ? `#${address}` : '');
}
