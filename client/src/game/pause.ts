/**
 * A pause in playback that ends when the player dismisses it, or by itself
 * after a while, whichever comes first. Used to hold the events after a card
 * until the card has been read.
 */
export type PauseEnd = "dismissed" | "timeout";

export interface Pause {
  /** Settles once, with how the pause ended. */
  done: Promise<PauseEnd>;
  /** End the pause now. Does nothing if it has already ended. */
  dismiss: () => void;
}

export function startPause(ms: number): Pause {
  let end: (how: PauseEnd) => void = () => {};
  const done = new Promise<PauseEnd>((resolve) => {
    const timer = setTimeout(() => resolve("timeout"), ms);
    // A promise settles only once, so a second dismiss (or a late timeout) does nothing.
    end = (how) => {
      clearTimeout(timer);
      resolve(how);
    };
  });
  return { done, dismiss: () => end("dismissed") };
}
