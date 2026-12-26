import { describe, expect, it } from "vitest";
import { BackStack, type HistoryLike } from "./backStack.js";

/** A browser history in memory: pushState adds an entry, back() moves down one and says popstate later. */
function browser(first: unknown = null) {
  const entries: unknown[] = [first];
  let at = 0;
  const waiting: Array<() => void> = [];
  const history: HistoryLike = {
    get state() {
      return entries[at];
    },
    pushState(state) {
      entries.splice(at + 1);
      entries.push(state);
      at++;
    },
    replaceState(state) {
      entries[at] = state;
    },
    back() {
      if (at === 0) return;
      at--;
      waiting.push(() => stack.popped());
    },
  };
  const timers: Array<() => void> = [];
  const stack = new BackStack(history, (run) => (timers.push(run), timers.length as unknown as ReturnType<typeof setTimeout>), (t) => void (timers[(t as unknown as number) - 1] = () => {}), () => startedAt);
  return {
    stack,
    /** The user presses the phone's Back. */
    pressBack: () => {
      history.back();
      waiting.splice(0).forEach((run) => run());
    },
    /** The moment passes: removals that waited run, and the popstate they cause arrives. */
    settle: () => {
      timers.splice(0).forEach((run) => run());
      waiting.splice(0).forEach((run) => run());
    },
    /** The moment passes, but the browser hasn't answered yet. */
    runTimers: () => timers.splice(0).forEach((run) => run()),
    /** The browser took out the top entry instead of the one it was asked to (it was pushed too soon). */
    loseTop: () => void entries.splice(at--, 1),
    depth: () => at,
  };
}

/** The time the stack's ids start from; a test sets it to be a page later. */
let startedAt = 1000;

describe("BackStack", () => {
  it("Back closes the open window and leaves the page where it was", () => {
    const b = browser();
    let closed = 0;
    b.stack.enter(() => closed++);
    expect(b.depth()).toBe(1);
    b.pressBack();
    expect(closed).toBe(1);
    expect(b.depth()).toBe(0);
  });

  it("with two windows open, Back closes the top one first, then the other", () => {
    const b = browser();
    const closed: string[] = [];
    b.stack.enter(() => closed.push("sheet"));
    b.stack.enter(() => closed.push("card"));
    b.pressBack();
    expect(closed).toEqual(["card"]);
    b.pressBack();
    expect(closed).toEqual(["card", "sheet"]);
    expect(b.depth()).toBe(0);
  });

  it("a window closed by its own X takes its entry out, so the next Back is not wasted", () => {
    const b = browser();
    let closed = 0;
    const entry = b.stack.enter(() => closed++);
    b.stack.leave(entry);
    b.settle();
    expect(b.depth()).toBe(0);
    // The entry's removal was ours: it closed nothing, and a later window is still closed by Back.
    expect(closed).toBe(0);
    b.stack.enter(() => closed++);
    b.pressBack();
    expect(closed).toBe(1);
  });

  it("a window that comes straight back (effects run twice in development) keeps its one entry", () => {
    const b = browser();
    const entry = b.stack.enter(() => {});
    b.stack.leave(entry);
    const again = b.stack.reenter(entry, () => {});
    b.settle();
    expect(again).toBe(entry);
    expect(b.depth()).toBe(1);
  });

  it("a card opened as the sheet closes (as tapping a property does): Back closes the card and goes past the sheet's entry", () => {
    const b = browser();
    const closed: string[] = [];
    const sheet = b.stack.enter(() => closed.push("sheet"));
    b.stack.leave(sheet); // the sheet closes itself...
    b.stack.enter(() => closed.push("card")); // ...as the card opens
    b.settle();
    expect(b.depth()).toBe(2);
    b.pressBack();
    b.settle();
    expect(closed).toEqual(["card"]);
    expect(b.depth()).toBe(0);
  });

  it("Back does nothing when no window is open (the page's own history is the page's)", () => {
    const b = browser();
    let closed = 0;
    const entry = b.stack.enter(() => closed++);
    b.pressBack();
    b.stack.leave(entry);
    b.settle();
    // Back with nothing open reaches the stack's popped() but there is nothing to close.
    b.stack.popped();
    expect(closed).toBe(1);
  });

  it("a window closed by Back doesn't take a second entry out when its component then goes away", () => {
    const b = browser();
    const entry = b.stack.enter(() => b.stack.leave(entry));
    b.pressBack();
    b.settle();
    expect(b.depth()).toBe(0);
  });

  it("a window's entry left over from before a reload is not taken for a window of this page", () => {
    startedAt = 1000;
    const before = browser();
    before.stack.enter(() => {}); // an earlier page opened a window, then was reloaded
    const left = { spinitWindow: 1001 };
    startedAt = 1000; // the new page starts its ids from the same time (a reload within a millisecond)
    const b = browser(left);
    // The new page strips the stale mark from the entry it starts on...
    let closed = 0;
    b.stack.enter(() => closed++);
    // ...so the first Back closes the new window instead of being wasted on the old entry.
    b.pressBack();
    expect(closed).toBe(1);
    expect(b.depth()).toBe(0);
  });

  it("ids of a later page are all above an earlier page's", () => {
    startedAt = 5000;
    const early = browser();
    const entry = early.stack.enter(() => {});
    startedAt = 6000;
    const late = browser({ spinitWindow: 5001 });
    let closed = 0;
    late.stack.enter(() => closed++);
    late.pressBack();
    expect(closed).toBe(1);
    expect(entry).toBeDefined();
    startedAt = 1000;
  });

  it("a window that opens while the browser is still going back past another gets its entry again", () => {
    const b = browser();
    const closed: string[] = [];
    const sheet = b.stack.enter(() => closed.push("sheet"));
    b.stack.leave(sheet);
    b.runTimers(); // the browser is told to go back, and hasn't said so yet...
    b.stack.enter(() => closed.push("offer")); // ...when an offer pops up
    b.loseTop(); // the entry that goes is the offer's
    b.settle();
    b.pressBack();
    expect(closed).toEqual(["offer"]);
    expect(b.depth()).toBe(0);
  });

  it("an address changes only once a closed window's entry is out of the history", () => {
    const b = browser();
    const changes: number[] = [];
    b.stack.whenSettled(() => changes.push(b.depth()));
    expect(changes).toEqual([0]); // nothing to wait for
    const sheet = b.stack.enter(() => {});
    b.stack.leave(sheet);
    b.stack.whenSettled(() => changes.push(b.depth()));
    b.runTimers();
    expect(changes).toEqual([0]);
    b.settle();
    expect(changes).toEqual([0, 0]);
  });
});
