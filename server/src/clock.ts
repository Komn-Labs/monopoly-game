/**
 * The turn clock of one online game (SPEC.md Part 2, C2). The server keeps it,
 * since a browser's own clock can't be trusted, and it follows the game (the
 * server applies every move to its own copy) to know whom the game is waiting
 * for. When time runs out, the clock names the move the server must send:
 * removing a player, or closing an auction.
 *
 * The rules, while the game waits for a player (on their turn):
 * - Not playing (since their last move, or the start of the wait) for
 *   `idleMs` (90 s) in all removes them, connected or not.
 * - A lost connection gives them `returnMs` (30 s) to come back; another
 *   player may add `extraMs` (1 minute), once a turn, if they had been idle
 *   for less than `kickAfterMs` (30 s) when the connection was lost.
 * - Back after a lost connection, they have `returnMs` to make their move.
 * - None of these goes past the `idleMs` in all.
 * - A player who stayed connected and hasn't played for `kickAfterMs` (30 s)
 *   can be voted out: the clock names the `openKick` move that opens the
 *   vote (the others' votes are rules, in the engine).
 * A move of theirs that the rules allow starts the count again (proposed).
 * In an auction the game waits for nobody in particular: it ends `auctionMs`
 * after it opens or after the last bid.
 *
 * Plain code with no timers: the caller gives the time and schedules the
 * next call (connections.ts).
 */
import { AUCTION_MS, openKickVote, type ClockView, type GameAction, type GameState, type PlayerId } from "@game/shared";

export type { ClockView };

export interface ClockTimes {
  idleMs: number;
  returnMs: number;
  extraMs: number;
  kickAfterMs: number;
  auctionMs: number;
}

export const CLOCK_TIMES: ClockTimes = {
  idleMs: 90_000,
  returnMs: 30_000,
  extraMs: 60_000,
  kickAfterMs: 30_000,
  // A little longer than the countdown the players see, which starts once the bid has been shown.
  auctionMs: AUCTION_MS + 1_000,
};

/** The move the server must send at `at` (a time in ms). */
export interface Due {
  at: number;
  action: GameAction;
}

/** Whom the game waits for: the current player, except in an auction or a finished game. */
function waitingFor(state: GameState): PlayerId | null {
  if (state.status !== "playing" || state.turn.stage.type === "auction") return null;
  return state.players[state.currentPlayerIndex]?.id ?? null;
}

export class TurnClock {
  private readonly times: ClockTimes;
  private player: PlayerId | null = null;
  private turn = 0;
  /** When the player's current spell of not playing began. */
  private since = 0;
  private lostAt: number | null = null;
  private backAt: number | null = null;
  /** The extra minute was given this turn; and for the connection lost now. */
  private extraGiven = false;
  private extendedNow = false;
  /** The vote to kick the waited-for player is open. */
  private kickOpen = false;
  private auction: { key: string; at: number } | null = null;

  constructor(times: Partial<ClockTimes> = {}) {
    this.times = { ...CLOCK_TIMES, ...times };
  }

  /**
   * The game changed (or began): `state` is the game now, `mover` the player
   * whose move the rules just allowed (null for none), `away` the players
   * whose connection is lost.
   */
  follow(state: GameState, now: number, mover: PlayerId | null, away: readonly PlayerId[]): void {
    const player = waitingFor(state);
    if (player !== this.player || state.turn.number !== this.turn) {
      // A new wait: a new turn, or back to the turn's player after an auction.
      const newTurn = state.turn.number !== this.turn;
      this.player = player;
      this.turn = state.turn.number;
      this.since = now;
      this.lostAt = player !== null && away.includes(player) ? now : null;
      this.backAt = null;
      this.extendedNow = false;
      if (newTurn) this.extraGiven = false;
    } else if (mover !== null && mover === player) {
      this.since = now;
      this.lostAt = null;
      this.backAt = null;
      this.extendedNow = false;
    }

    this.kickOpen = openKickVote(state) !== null;

    const stage = state.turn.stage;
    if (state.status === "playing" && stage.type === "auction") {
      const key = `${state.turn.number}:${stage.tileIndex}:${stage.highBid}:${stage.highBidderId}`;
      if (this.auction?.key !== key) this.auction = { key, at: now };
    } else {
      this.auction = null;
    }
  }

  /** A player's connection was lost. Only the player the game waits for is timed. */
  lost(playerId: PlayerId, now: number): void {
    if (playerId !== this.player || this.lostAt !== null) return;
    this.lostAt = now;
    this.backAt = null;
    this.extendedNow = false;
  }

  /** A player is back after a lost connection. */
  back(playerId: PlayerId, now: number): void {
    if (playerId !== this.player || this.lostAt === null) return;
    this.lostAt = null;
    this.backAt = now;
    this.extendedNow = false;
  }

  /** Whether another player may give the waited-for player the extra minute now. */
  canExtend(): boolean {
    return this.lostAt !== null && !this.extraGiven && this.lostAt - this.since < this.times.kickAfterMs;
  }

  /** `by` gives the player who lost the connection the extra minute; false if not allowed (then nothing changes). */
  extend(by: PlayerId): boolean {
    if (by === this.player || !this.canExtend()) return false;
    this.extraGiven = true;
    this.extendedNow = true;
    return true;
  }

  /** When the player the game waits for is removed, and why; null if it waits for nobody. */
  private removal(): { at: number; reason: ClockView["reason"]; playerId: PlayerId } | null {
    if (this.player === null) return null;
    const limit = this.since + this.times.idleMs;
    const { returnMs, extraMs } = this.times;
    const at =
      this.lostAt !== null
        ? this.lostAt + returnMs + (this.extendedNow ? extraMs : 0)
        : this.backAt !== null
          ? this.backAt + returnMs
          : limit;
    return { at: Math.min(at, limit), reason: this.lostAt !== null ? "disconnected" : "idle", playerId: this.player };
  }

  /** The next move the server must send, and when: the earliest of the removal, the vote to kick and the auction end. */
  next(): Due | null {
    return this.dues()[0] ?? null;
  }

  /** Every move the server will send, earliest first. */
  dues(): Due[] {
    const removal = this.removal();
    const due: Due[] = [];
    if (removal) due.push({ at: removal.at, action: { type: "removePlayer", playerId: removal.playerId, reason: removal.reason } });
    // Only for a player who stayed connected: one who lost the connection has the shorter wait of their own.
    if (this.player !== null && !this.kickOpen && this.lostAt === null && this.backAt === null) {
      due.push({ at: this.since + this.times.kickAfterMs, action: { type: "openKick", playerId: this.player } });
    }
    if (this.auction) due.push({ at: this.auction.at + this.times.auctionMs, action: { type: "closeAuction" } });
    return due.sort((a, b) => a.at - b.at);
  }

  /** What the browsers are told, at `now`; null while the game waits for nobody. */
  view(now: number): ClockView | null {
    const removal = this.removal();
    if (!removal) return null;
    return {
      playerId: removal.playerId,
      removeInMs: Math.max(0, removal.at - now),
      reason: removal.reason,
      canExtend: this.canExtend(),
    };
  }
}
