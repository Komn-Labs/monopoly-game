/**
 * Agreeing before playing online (SPEC.md Part 2, C5): to the terms of use and
 * the privacy policy, and to be counted when they come back (counted.ts). Asked
 * once in each browser, the first time a player creates a room or joins one,
 * and again when `TERMS_VERSION` changes. There are no accounts, so only this
 * browser knows it.
 */
import type { SessionStorage } from "./onlineSession.js";

/** The day the terms last changed in a way that players must accept again. Not for a better wording. */
export const TERMS_VERSION = "2026-12-26";
/** The youngest who may play online. */
export const MIN_AGE = 13;

export const TERMS_KEY = "boardgame.terms";

export function hasAccepted(store: SessionStorage | null): boolean {
  try {
    return store?.getItem(TERMS_KEY) === TERMS_VERSION;
  } catch {
    return false;
  }
}

export function keepAccepted(store: SessionStorage | null): void {
  try {
    store?.setItem(TERMS_KEY, TERMS_VERSION);
  } catch {
    // Full or off: asked again after a reload.
  }
}

/** Asks at most once at a time, and never again once accepted. `show` opens and closes the window; `onAccepted` hears of a yes as it is given, not of one from before. */
export class TermsQuestion {
  private accepted: boolean;
  private waiting: Array<(yes: boolean) => void> = [];

  constructor(
    private readonly store: SessionStorage | null,
    private readonly show: (open: boolean) => void,
    private readonly onAccepted: () => void = () => {},
  ) {
    this.accepted = hasAccepted(store);
  }

  /** Whether the player may go on: at once if they have accepted, or else once they answer. */
  ask = (): Promise<boolean> => {
    if (this.accepted) return Promise.resolve(true);
    this.show(true);
    return new Promise((answered) => this.waiting.push(answered));
  };

  answer = (yes: boolean): void => {
    if (yes) {
      this.accepted = true;
      keepAccepted(this.store);
      this.onAccepted();
    }
    this.show(false);
    this.waiting.splice(0).forEach((answered) => answered(yes));
  };
}
