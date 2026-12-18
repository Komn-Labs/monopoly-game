/**
 * Plays voice messages by themselves as they arrive, one after another. Only
 * what arrives live is given to it (useOnlineGame.ts), never the history, so
 * joining or reloading replays nothing.
 *
 *   - Nothing plays with the sound off.
 *   - It waits while the player records or plays a message by hand (`hold`).
 *   - A browser may refuse sound until the player has clicked or pressed a key
 *     on the page (after a reload, say): the message then waits for that.
 */
import { soundOn } from "./sound.js";

/** A message to play, and whose it is. */
export interface SpokenMessage {
  name: string;
  audio: Uint8Array | ArrayBuffer;
  mime: string;
}

export interface VoiceStatus {
  name: string;
  /** The browser wants a click or a key first. */
  blocked: boolean;
}

/** What it needs from the browser (given, so it can be tested without one). */
export interface VoiceOutput {
  /** Loads a message and starts it. Rejects if the browser refuses or can't play it. */
  play: (message: SpokenMessage, onEnd: () => void) => Promise<void>;
  pause: () => void;
  /** Goes on after `pause`. */
  resume: () => Promise<void>;
  stop: () => void;
  /** Calls back at the player's next click or key. Returns a way to stop waiting. */
  onNextGesture: (run: () => void) => () => void;
  soundOn: () => boolean;
}

export class VoicePlayer {
  private queue: SpokenMessage[] = [];
  private current: SpokenMessage | null = null;
  private started = false;
  private holds = 0;
  private stopWaiting: (() => void) | null = null;
  private shown: VoiceStatus | null = null;
  private listeners = new Set<() => void>();

  constructor(private readonly output: VoiceOutput) {}

  add(message: SpokenMessage): void {
    if (!this.output.soundOn()) return;
    this.queue.push(message);
    this.next();
  }

  /** Pauses until the returned function is called; several may hold at once. */
  hold(): () => void {
    this.holds += 1;
    if (this.holds === 1 && this.started) this.output.pause();
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      this.holds -= 1;
      if (this.holds > 0) return;
      if (this.current) this.start(this.current);
      else this.next();
    };
  }

  /** Stops the one playing and goes on to the next. */
  skip = (): void => {
    this.finish();
    this.next();
  };

  /** Stops, and forgets what was waiting (leaving the room, or sound turned off). */
  clear = (): void => {
    this.queue = [];
    this.finish();
  };

  status = (): VoiceStatus | null => this.shown;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private next(): void {
    if (this.current || this.holds > 0) return;
    const message = this.queue.shift();
    if (!message) return;
    this.current = message;
    this.start(message);
  }

  private start(message: SpokenMessage): void {
    this.stopWaiting?.();
    this.stopWaiting = null;
    this.show({ name: message.name, blocked: false });
    // What comes back late, about a message already done with, changes nothing.
    const isCurrent = () => this.current === message;
    const going = this.started
      ? this.output.resume()
      : this.output.play(message, () => {
          if (isCurrent()) this.skip();
        });
    this.started = true;
    going.catch((error: unknown) => {
      const name = error instanceof Error || error instanceof DOMException ? error.name : "";
      // Paused before it got going: whoever paused it starts it again.
      if (!isCurrent() || name === "AbortError") return;
      if (name !== "NotAllowedError") {
        console.warn("Couldn't play a voice message:", error);
        return this.skip();
      }
      this.show({ name: message.name, blocked: true });
      this.stopWaiting?.();
      this.stopWaiting = this.output.onNextGesture(() => {
        this.stopWaiting = null;
        if (isCurrent() && this.holds === 0) this.start(message);
      });
    });
  }

  private finish(): void {
    this.stopWaiting?.();
    this.stopWaiting = null;
    if (this.started) this.output.stop();
    this.started = false;
    this.current = null;
    this.show(null);
  }

  private show(status: VoiceStatus | null): void {
    this.shown = status;
    this.listeners.forEach((listener) => listener());
  }
}

/** The page's own output: one audio element for every message, as phones allow sound one element at a time. */
function pageOutput(): VoiceOutput {
  let element: HTMLAudioElement | null = null;
  let url: string | null = null;
  const stop = () => {
    if (element) {
      element.onended = null;
      element.pause();
      element.removeAttribute("src");
    }
    if (url) URL.revokeObjectURL(url);
    url = null;
  };
  return {
    play: async (message, onEnd) => {
      stop();
      element ??= new Audio();
      url = URL.createObjectURL(new Blob([message.audio as BlobPart], { type: message.mime }));
      element.src = url;
      element.onended = onEnd;
      await element.play();
    },
    pause: () => element?.pause(),
    resume: async () => {
      await element?.play();
    },
    stop,
    onNextGesture: (run) => {
      const events = ["click", "keydown"] as const;
      const off = () => events.forEach((event) => document.removeEventListener(event, once, true));
      const once = () => {
        off();
        run();
      };
      events.forEach((event) => document.addEventListener(event, once, true));
      return off;
    },
    soundOn,
  };
}

export const voicePlayer = new VoicePlayer(pageOutput());
