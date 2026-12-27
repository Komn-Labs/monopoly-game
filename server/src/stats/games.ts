/**
 * A record of every online game, for the admin page (docs/ADMIN.md, section
 * 6): written when it starts and again when it is over, with no name, no room
 * code and nothing anyone said. What happened in it is counted at its end
 * (retell.ts), in parts, so that the other games go on meanwhile.
 */
import { createHash } from "node:crypto";
import { PLAYER_COLORS, type GameStart, type Room } from "@game/shared";
import type { Countries } from "../countries.js";
import type { RoomStore } from "../rooms.js";
import { retell, type Happened } from "./retell.js";
import type { Statement, Stats, Value } from "./stats.js";

export type Ending = "winner" | "everyone-left" | "lost";

/** What isn't in a game's moves: how players talked (never what was said), and how many lost the connection and came back. In memory only: a restart forgets it. */
interface Notes {
  written: boolean;
  voice: boolean;
  live: boolean;
  back: number;
}

/** These columns keep what an earlier end of the same game knew. */
const NOTED: ReadonlySet<string> = new Set<keyof Notes>(["written", "voice", "live", "back"]);

/** A game without an end is given up as lost this long after its start, if its room isn't open. */
export const LOST_AFTER_MS = 24 * 3_600_000;

type Row = Record<string, Value>;

const list = (names: string[]) => names.join(", ");
/** Adds a row, or changes what `also` says in the one that is there. */
const insert = (row: Row, also: string): Statement => [
  `INSERT INTO games (${list(Object.keys(row))}) VALUES (${list(Object.keys(row).map(() => "?"))}) ON CONFLICT (id) DO ${also}`,
  ...Object.values(row),
];

/** Closes the records of games that nobody ended: the server stopped, and their room is gone. */
export const giveUpLost = (now: number, open: readonly string[]): Statement => [
  "UPDATE games SET ending = 'lost' WHERE ending IS NULL AND started_at < ? AND id NOT IN (SELECT value FROM json_each(?))",
  now - LOST_AFTER_MS,
  JSON.stringify(open),
];

/** The same for a game that a browser brought back after a restart. */
export const recordId = (seed: string): string => createHash("sha256").update(`game ${seed}`).digest("base64url");

const colorName = (value: string): string => PLAYER_COLORS.find((color) => color.value === value)?.name ?? "unknown";

export class GameRecords {
  private readonly notes = new Map<string, Notes>();
  /** The games that ended since the server started, and how. */
  private readonly told = new Map<string, Ending>();
  /** One after the other. */
  private telling: Promise<void> = Promise.resolve();

  constructor(
    private readonly stats: Stats,
    private readonly store: RoomStore,
    private readonly countries: Countries,
    private readonly version: string,
  ) {
    stats.openGames = () => store.all().flatMap(({ code }) => store.game(code)?.start.seed ?? []).map(recordId);
  }

  note(code: string, what: "written" | "voice" | "live" | "back"): void {
    const notes = this.notesOf(code);
    if (what === "back") notes.back++;
    else notes[what] = true;
  }

  /** The room's game has just started. */
  began(code: string): void {
    this.stats.keep(insert(this.beginning(code), "NOTHING"));
  }

  /**
   * The room's game is over: it has a winner, or its room is about to close. Said again, it changes nothing; but a game that
   * everyone left can be brought back by a browser's copy and played to its end: then it has a winner after all.
   */
  over(code: string, endedAt = Date.now()): void {
    const game = this.store.game(code);
    const followed = this.store.followed(code);
    if (!game || !followed) return;
    const beginning = this.beginning(code);
    const { state } = followed;
    const left = state.players.every((player) => player.bot || player.removed);
    const winner = state.status === "finished" && !left ? state.players.findIndex((player) => player.id === state.winnerId) : -1;
    const ending: Ending = winner < 0 ? "everyone-left" : "winner";
    const id = recordId(game.start.seed);
    if (this.told.has(id) && (ending !== "winner" || this.told.get(id) === "winner")) return;
    this.told.set(id, ending);
    const { written, voice, live, back } = this.notesOf(code);
    const end: Row = {
      ended_at: Math.max(endedAt, Number(beginning.started_at)),
      ending,
      winner_bot: winner < 0 ? null : Number(state.players[winner]!.bot === true),
      winner_seat: winner < 0 ? null : winner,
      written: Number(written),
      voice: Number(voice),
      live: Number(live),
      back,
    };
    this.telling = this.telling.then(async () => {
      // Without what happened the record is still worth keeping.
      const happened = await this.tell(game.start, game.moves).catch((error: unknown) => (console.warn("A finished game couldn't be counted:", error), null));
      const row = { ...end, ...(happened && counted(happened, winner >= 0)) };
      const columns = Object.keys(row).map((column) => `${column} = ${NOTED.has(column) ? `max(coalesce(${column}, 0), excluded.${column})` : `excluded.${column}`}`);
      this.stats.keep(insert({ ...beginning, ...row }, `UPDATE SET ${list(columns)} WHERE ended_at IS NULL OR (ending = 'everyone-left' AND excluded.ending = 'winner')`));
      // The server may stop soon after the last player leaves.
      this.stats.hurry();
    });
  }

  closed(code: string): void {
    this.notes.delete(code);
  }

  /** Every game that ended is told. */
  settled(): Promise<void> {
    return this.telling;
  }

  private async tell(start: GameStart, moves: Parameters<typeof retell>[1]): Promise<Happened> {
    const telling = retell(start, moves);
    for (;;) {
      await new Promise((resume) => setTimeout(resume, 0));
      const next = telling.next();
      if (next.done) return next.value;
    }
  }

  private notesOf(code: string): Notes {
    const notes = this.notes.get(code) ?? { written: false, voice: false, live: false, back: 0 };
    this.notes.set(code, notes);
    return notes;
  }

  private beginning(code: string): Row {
    const { start } = this.store.game(code)!;
    const { visibility } = this.store.get(code) as Room;
    const { openedAt, beganAt } = this.store.timesOf(code);
    const people = start.seats.filter((seat) => !seat.bot);
    const { maxPlayers: _size, ...rules } = start.settings;
    const sorted = (names: string[]) => JSON.stringify(names.sort());
    return {
      id: recordId(start.seed),
      // Not known for a game that a browser brought back: then it is its end, or now.
      started_at: beganAt ?? Date.now(),
      waited: openedAt !== null && beganAt !== null ? Math.round((beganAt - openedAt) / 1000) : null,
      public: Number(visibility === "public"),
      players: people.length,
      bots: start.seats.length - people.length,
      // In alphabetical order: not who sat where.
      countries: sorted(people.map(({ id }) => this.countries.of(code, id))),
      characters: sorted(people.map(({ color }) => colorName(color))),
      settings: JSON.stringify(rules),
      version: this.version,
    };
  }
}

function counted({ firstSet, firstOut, winnerSet, removals, money, dice, tiles, ...numbers }: Happened, won: boolean): Row {
  return {
    ...numbers,
    first_set: firstSet,
    first_out: firstOut,
    winner_set: won ? winnerSet : null,
    removals: JSON.stringify(removals),
    money: JSON.stringify(money),
    dice: JSON.stringify(dice),
    tiles: JSON.stringify(tiles),
  };
}
