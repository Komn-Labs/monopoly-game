/**
 * The phone's Back button closes the top window or sheet instead of leaving the game (13.2). A window
 * that can be closed takes one entry in the browser's history when it opens (same address); Back then
 * removes that entry, which closes the window. A window closed some other way (its X, Escape, a tap
 * outside) takes its entry out again, so the next Back isn't wasted on it.
 *
 * Plain code that is given the browser's `history` and `popstate`, so it is tested without a page.
 */

/** The part of `window.history` this uses. */
export interface HistoryLike {
  state: unknown;
  pushState(state: unknown, title: string): void;
  replaceState(state: unknown, title: string): void;
  back(): void;
}

interface Entry {
  id: number;
  close: () => void;
  /** Its history entry was taken out already (by Back), or never made. */
  pushed: boolean;
  /** A removal waiting a moment, cancelled if the window comes straight back (React re-runs effects in development). */
  leaving: ReturnType<typeof setTimeout> | undefined;
  /** The window is gone but another opened over it, so its entry stays until Back reaches it and goes on past it. */
  dead: boolean;
}

const KEY = "spinitWindow";
const idOf = (state: unknown): number | null =>
  typeof state === "object" && state !== null && typeof (state as Record<string, unknown>)[KEY] === "number" ? ((state as Record<string, number>)[KEY] ?? null) : null;

export class BackStack {
  private open: Entry[] = [];
  /** Ids start from the time, so an entry that an earlier page (before a reload) left in the history can't pass for one of this page's. */
  private lastId: number;
  /** `back()` calls made by this class whose `popstate` is still to come: they close nothing. */
  private ours = 0;
  /** What waits for the history to be still (`whenSettled`). */
  private waiting: Array<() => void> = [];

  constructor(
    private readonly history: HistoryLike,
    private readonly later: (run: () => void) => ReturnType<typeof setTimeout> = (run) => setTimeout(run, 0),
    private readonly cancel: (timer: ReturnType<typeof setTimeout>) => void = (timer) => clearTimeout(timer),
    now: () => number = () => Date.now(),
  ) {
    this.lastId = now();
    // The page was reloaded with a window open: its entry is still here, but its window is not.
    if (idOf(history.state) !== null) history.replaceState(null, "");
  }

  /** A window opens: it can now be closed with Back. Returns its handle for `leave`. */
  enter(close: () => void): Entry {
    const entry: Entry = { id: ++this.lastId, close, pushed: true, leaving: undefined, dead: false };
    this.history.pushState({ [KEY]: entry.id }, "");
    this.open.push(entry);
    return entry;
  }

  /** The same window again (the page runs its effects twice in development): it keeps its entry. */
  reenter(entry: Entry, close: () => void): Entry {
    if (entry.leaving !== undefined) {
      this.cancel(entry.leaving);
      entry.leaving = undefined;
      entry.close = close;
      return entry;
    }
    return this.enter(close);
  }

  /** The window closed some other way than Back: its history entry goes too, or, with another window over it, when Back gets there. */
  leave(entry: Entry): void {
    if (!this.open.includes(entry)) return;
    entry.leaving = this.later(() => {
      entry.leaving = undefined;
      entry.dead = true;
      this.skipDead();
      this.settled();
    });
  }

  /**
   * Runs `change`, a change of the page's address, once no entry of ours is on its way out: at once, or a moment
   * later. The browser goes back in its own time, and an address set before it has would be left behind.
   */
  whenSettled(change: () => void): void {
    this.waiting.push(change);
    this.settled();
  }

  private settled(): void {
    if (this.ours > 0 || this.open.some((entry) => entry.leaving !== undefined)) return;
    this.waiting.splice(0).forEach((change) => change());
  }

  /** The browser's `popstate`: Back (or forward) moved through the history. */
  popped(): void {
    if (this.ours > 0) {
      this.ours--;
      if (this.ours === 0) this.putBack();
      this.skipDead();
      this.settled();
      return;
    }
    // Back removed the entries above the one the browser is at now: close those windows, top first.
    const now = idOf(this.history.state) ?? 0;
    const gone = this.open.filter((entry) => entry.id > now);
    this.open = this.open.filter((entry) => entry.id <= now);
    for (const entry of gone.reverse()) {
      entry.pushed = false;
      if (!entry.dead) entry.close();
    }
    this.skipDead();
    this.settled();
  }

  /** A window that opened while the browser was still going back lost its entry to that: it gets it again. */
  private putBack(): void {
    const now = idOf(this.history.state) ?? 0;
    const lost = this.open.filter((entry) => entry.id > now);
    this.open = this.open.filter((entry) => entry.id <= now || !entry.dead);
    for (const entry of lost) if (!entry.dead) this.history.pushState({ [KEY]: entry.id }, "");
  }

  /** The browser is at the entry of a window that is gone: one more Back, past it. */
  private skipDead(): void {
    const now = idOf(this.history.state);
    const entry = now === null ? undefined : this.open.find((e) => e.id === now);
    if (!entry?.dead) return;
    this.open = this.open.filter((e) => e !== entry);
    this.ours++;
    this.history.back();
  }
}
