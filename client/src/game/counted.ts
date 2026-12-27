/**
 * Whether we may count this player when they come back (docs/ADMIN.md,
 * section 6). Asked once, before an online game. After a yes this browser keeps
 * a random number and says it when the player is in an online game; the server
 * keeps only its hash. Before an answer nothing is kept or said, and after a no
 * only the no is kept, here, so that nobody is asked twice.
 */
import type { Connection } from "../connection.js";
import type { SessionStorage } from "./onlineSession.js";

export const COUNTED_KEY = "boardgame.counted";
/** Numbers of players who changed their mind, until the server has forgotten them too. */
export const FORGET_KEY = "boardgame.forget";
/** 13 months, as the server keeps it (server/src/stats/players.ts); then the player is asked again. */
export const COUNTED_DAYS = 395;

const DAY_MS = 86_400_000;
const NO = "no";
/** The number, and when it was made. */
const YES = /^([0-9a-f]{32}) (\d+)$/;

const randomNumber = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");

export class Counted {
  /** Asked on this visit already, in whichever page of it. */
  asked = false;

  constructor(
    private readonly store: SessionStorage | null,
    private readonly newNumber: () => string = randomNumber,
  ) {}

  /** What the player said; null: nothing yet, or longer than 13 months ago. */
  get answer(): "yes" | "no" | null {
    const kept = this.read(COUNTED_KEY);
    return kept === NO ? "no" : this.number === null ? null : "yes";
  }

  /** The random number, only after a yes. */
  get number(): string | null {
    const [, number, since] = YES.exec(this.read(COUNTED_KEY) ?? "") ?? [];
    if (number === undefined) return null;
    if (Date.now() - Number(since) < COUNTED_DAYS * DAY_MS) return number;
    this.forget(number);
    this.write(COUNTED_KEY, null);
    return null;
  }

  /** Whether an answer can be kept: without that there is no use in asking. */
  get canKeep(): boolean {
    return this.store !== null;
  }

  say(yes: boolean): void {
    const { number } = this;
    if (yes && number === null) this.write(COUNTED_KEY, `${this.newNumber()} ${Date.now()}`);
    if (yes) return;
    if (number !== null) this.forget(number);
    this.write(COUNTED_KEY, NO);
  }

  /** What the server still has to forget. */
  get toForget(): string[] {
    return (this.read(FORGET_KEY) ?? "").split(" ").filter(Boolean);
  }

  /** The server has nothing of this number any more. */
  forgotten(number: string): void {
    this.write(FORGET_KEY, this.toForget.filter((one) => one !== number).join(" ") || null);
  }

  private forget(number: string): void {
    this.write(FORGET_KEY, [...this.toForget, number].join(" "));
  }

  private read(key: string): string | null {
    try {
      return this.store?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  private write(key: string, value: string | null): void {
    try {
      if (value === null) this.store?.removeItem(key);
      else this.store?.setItem(key, value);
    } catch {
      // Full or off: nothing is kept, so nothing is counted.
    }
  }
}

/** Asks at most once a visit, and never someone who has answered. `show` opens and closes the window. */
export class CountedQuestion {
  private waiting: Array<() => void> = [];

  constructor(
    private readonly counted: Counted,
    private readonly show: (open: boolean) => void,
  ) {}

  /** Done once they answered, or at once if there is nothing to ask. */
  ask = (): Promise<void> => {
    if (!this.counted.canKeep || this.counted.answer !== null || (this.counted.asked && this.waiting.length === 0)) return Promise.resolve();
    this.counted.asked = true;
    this.show(true);
    return new Promise((answered) => this.waiting.push(answered));
  };

  /** null: closed without an answer. The game goes on, and the next visit asks again. */
  answer = (yes: boolean | null): void => {
    if (yes !== null) this.counted.say(yes);
    this.show(false);
    this.waiting.splice(0).forEach((answered) => answered());
  };
}

type Line = Pick<Connection, "connected" | "on" | "emit" | "emitWithAck">;
/** How long the page stays connected only to have a number forgotten: the server writes within 15 s. */
export const LONGEST_FORGET_MS = 60_000;

/** Says to the server what there is to say. */
export class CountedTeller {
  /** Asked over this connection, and not answered yet. */
  private readonly asked = new Set<string>();
  private done: () => void = () => {};

  constructor(
    private readonly counted: Counted,
    private readonly line: Line,
    /** Wants the connection until the returned function is called. */
    private readonly want: () => () => void,
  ) {
    line.on("connect", () => this.forgetAll());
  }

  /** The player is in an online game. */
  inGame(): void {
    const { number } = this.counted;
    if (number !== null) this.line.emit("player:counted", number);
  }

  /** They changed their mind: connects for it, also from a page that needs no server. What can't be said now is said at the next connection. */
  forget(): void {
    if (this.counted.toForget.length === 0) return;
    this.done();
    const release = this.want();
    const timer = setTimeout(() => this.done(), LONGEST_FORGET_MS);
    this.done = () => {
      clearTimeout(timer);
      release();
      this.done = () => {};
    };
    if (this.line.connected) this.forgetAll();
  }

  private forgetAll(): void {
    for (const number of this.counted.toForget) {
      if (this.asked.has(number)) continue;
      this.asked.add(number);
      this.line
        .emitWithAck("player:forget", number)
        // `ok` missing: it was refused, as too much came at once.
        .then(({ ok }) => void (ok && this.counted.forgotten(number)))
        .catch(() => {}) // the connection was lost: said again at the next
        .finally(() => {
          this.asked.delete(number);
          if (this.counted.toForget.length === 0) this.done();
        });
    }
  }
}
