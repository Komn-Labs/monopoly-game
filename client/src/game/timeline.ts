/**
 * The time a move takes on screen, kept against one clock. A wait ends at a
 * moment worked out beforehand, not "so long after the last one ended": a slow
 * or hidden page that is late for one step makes it up in the next, so it
 * shows the same card at the same time as every other browser.
 */
export interface Clock {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

export const pageClock: Clock = {
  now: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export class Timeline {
  /** `at`: when the move begins, or should have. */
  constructor(
    private at: number,
    private readonly clock: Clock = pageClock,
  ) {}

  /** When the last step ended, or should have: the next move begins there at the earliest. */
  get end(): number {
    return this.at;
  }

  /** Until `ms` after the end of the last step; at once if that has passed. */
  async wait(ms: number): Promise<void> {
    this.at += ms;
    const left = this.at - this.clock.now();
    if (left > 0) await this.clock.sleep(left);
  }
}
