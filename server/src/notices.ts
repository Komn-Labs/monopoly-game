/**
 * Who is called back to the game, and when (13.9): a player whose page is hidden, or whose connection is gone, hears that the
 * host started the game, that it is their turn, that someone offers them a trade, and that their turn clock is nearly out. Never
 * someone who is looking at the game, and only who asked for it (`push:on`).
 *
 * It follows the games the server follows anyway for the turn clock, and never changes one. An address is held in memory with the
 * seat and goes with it: it is not saved, so after a restart the page gives it again when it is back.
 *
 * Plain code with no connections: connections.ts tells it what happens.
 */
import type { GameState, Notice, PlayerId, PushAddress } from "@game/shared";
import type { SendPush } from "./push.js";

/** The clock's warning comes with this much left. */
export const NEARLY_OUT_MS = 20_000;
/** Offers can be made as fast as a program likes: no more than one notice of them in this time. */
export const OFFER_GAP_MS = 15_000;
/** A notice that comes when the turn is long over helps nobody: a phone that is off for longer gets none. */
const TTL_S: Record<Notice["kind"], number> = { started: 90, turn: 90, offer: 90, clock: 15 };

/**
 * Google can say "no such address" of one it gave a browser a moment ago, and take it seconds later (seen with a new Brave: refused at
 * once, taken 10 s later). Until an address is this old, that answer is not believed: the notice is sent again.
 */
export const NEW_ADDRESS_MS = 60_000;
export const AGAIN_AFTER_MS = [2_000, 4_000, 8_000, 16_000];

/** Sent readably, for the service to put a newer notice in the place of an older one: it must not tell the room's code. */
const newMark = (): string => Buffer.from(crypto.getRandomValues(new Uint8Array(12))).toString("base64url");

interface Held {
  /** The room the seat is in. */
  code: string;
  /** The page is shown, and connected. */
  looking: boolean;
  /** Where to call them back, if they asked for it. */
  address?: PushAddress;
  /** When this address was first given. */
  since: number;
  /** What the push service knows this seat by. */
  readonly mark: string;
  /** The last notice of each topic: only that one may be sent again. */
  last: Map<string, Notice>;
  offeredAt: number;
}

export class Notices {
  private readonly seats = new Map<PlayerId, Held>();
  /** What was told of each game: the turn it is, the first offer not yet told, and whether the clock's warning was given in this wait. */
  private readonly games = new Map<string, { turn: number; nextOffer: number; warned: boolean }>();

  constructor(
    private readonly send: SendPush | undefined,
    private readonly now: () => number = Date.now,
    private readonly later: (run: () => void, ms: number) => void = (run, ms) => void setTimeout(run, ms),
  ) {}

  /** A player took this seat, or came back to it: they look at the game. */
  seated(code: string, id: PlayerId): void {
    const held = this.seats.get(id);
    if (held) held.looking = true;
    else this.seats.set(id, { code, looking: true, since: -Infinity, mark: newMark(), last: new Map(), offeredAt: -Infinity });
  }

  /** The player looks at the game, or no longer does (their page is hidden, or their connection lost). */
  looking(id: PlayerId, looking: boolean): void {
    const held = this.seats.get(id);
    if (held) held.looking = looking;
  }

  /** The player wants to be called back at this address; without one, no longer. */
  callAt(id: PlayerId, address?: PushAddress): void {
    const held = this.seats.get(id);
    if (!held) return;
    // Given again at every seat: that doesn't make it new.
    if (address?.endpoint !== held.address?.endpoint) held.since = this.now();
    held.address = address;
  }

  /** Whether this player can be called back. */
  canCall(id: PlayerId): boolean {
    return this.send !== undefined && this.seats.get(id)?.address !== undefined;
  }

  /** The seat is given up. */
  gone(id: PlayerId): void {
    this.seats.delete(id);
  }

  /** The room is gone, with every seat in it: also those of players who weren't connected any more. */
  closed(code: string): void {
    this.games.delete(code);
    for (const [id, held] of this.seats) if (held.code === code) this.seats.delete(id);
  }

  /** How many seats are held: none once their rooms are gone. */
  get size(): number {
    return this.seats.size;
  }

  /** The host started the game: everyone but them hears it, and the first player that it is their turn, in one notice. */
  started(code: string, state: GameState, by: PlayerId): void {
    this.games.set(code, { turn: state.turn.number, nextOffer: state.nextOfferId, warned: false });
    const first = state.players[state.currentPlayerIndex]?.id;
    for (const { id } of state.players) if (id !== by) this.tell(id, { kind: "started", code, yourTurn: id === first });
  }

  /** The game after a move. The first time a game is seen (after a restart) nothing in it is news. */
  follow(code: string, state: GameState): void {
    const told = this.games.get(code);
    if (!told) {
      this.games.set(code, { turn: state.turn.number, nextOffer: state.nextOfferId, warned: false });
      return;
    }
    if (state.status !== "playing") return;
    if (state.turn.number !== told.turn) {
      told.turn = state.turn.number;
      const player = state.players[state.currentPlayerIndex];
      if (player) this.tell(player.id, { kind: "turn", code });
    }
    const offers = state.offers.filter(({ id }) => id >= told.nextOffer);
    told.nextOffer = state.nextOfferId;
    for (const { from, to } of offers) {
      const held = this.seats.get(to);
      if (!held || this.now() - held.offeredAt < OFFER_GAP_MS) continue;
      const name = state.players.find(({ id }) => id === from)?.name ?? "";
      if (this.tell(to, { kind: "offer", code, from: name })) held.offeredAt = this.now();
    }
  }

  /** The turn clock changed, or its warning is due: `leftMs` until this player is removed. How long to wait before asking again, or null. */
  clock(code: string, playerId: PlayerId, leftMs: number, nearlyOutMs: number): number | null {
    const told = this.games.get(code);
    if (!told) return null;
    if (leftMs > nearlyOutMs) {
      told.warned = false;
      return leftMs - nearlyOutMs;
    }
    if (!told.warned) this.tell(playerId, { kind: "clock", code, seconds: Math.round(leftMs / 1000) });
    // Someone who watched it run down needs no notice once they look away either.
    told.warned = true;
    return null;
  }

  /** Whether there was someone to tell. */
  private tell(id: PlayerId, notice: Notice): boolean {
    const held = this.seats.get(id);
    if (!this.send || !held?.address || held.looking) return false;
    // An offer doesn't take the place of "your turn", nor the other way round.
    const topic = `${held.mark}-${notice.kind === "offer" ? "offer" : "turn"}`;
    held.last.set(topic, notice);
    this.call(id, held, notice, topic, this.games.get(notice.code)?.turn, 0);
    return true;
  }

  private call(id: PlayerId, held: Held, notice: Notice, topic: string, turn: number | undefined, tries: number): void {
    const { address } = held;
    if (!address) return;
    void this.send!(address, notice, { ttlS: TTL_S[notice.kind], topic }).then((result) => {
      if (result === "sent" || held.address?.endpoint !== address.endpoint) return;
      if (result === "gone" && this.now() - held.since >= NEW_ADDRESS_MS) {
        held.address = undefined;
        return;
      }
      // Anything else that failed (the service is busy, or took too long) is tried once more.
      const wait = result === "failed" && tries > 0 ? undefined : AGAIN_AFTER_MS[tries];
      // The clock's warning would come too late to be true.
      if (wait === undefined || notice.kind === "clock") return;
      this.later(() => {
        // Not if the player came back, left, was told something newer, or their turn is over.
        if (this.seats.get(id) !== held || held.looking || held.last.get(topic) !== notice) return;
        const over = this.games.get(notice.code)?.turn !== turn;
        if (notice.kind === "turn" && over) return;
        // That the game started is still news; whose turn it was is not.
        const now = notice.kind === "started" && over ? { ...notice, yourTurn: false } : notice;
        held.last.set(topic, now);
        this.call(id, held, now, topic, turn, tries + 1);
      }, wait);
    });
  }
}
