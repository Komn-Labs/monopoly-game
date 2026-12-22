import { DEFAULT_THEME, type ThemeId } from "./themes.js";

/** A game's house rules and its theme. Online, the room's host chooses them before the start (step 7.4). */
export interface GameSettings {
  maxPlayers: number;
  startingCash: number;
  /** Put unbought properties up for auction when a player declines to buy. */
  auctions: boolean;
  /** Double the base rent when a player owns a full colour set. */
  doubleRentOnFullSet: boolean;
  /** Taxes and fees collect in a pot; landing on the Holiday tile pays it out. */
  holidayPot: boolean;
  /** Players in jail still collect rent. */
  collectRentInJail: boolean;
  /** How the game looks (themes.ts). No rule reads it. */
  themeId: ThemeId;
}

export const DEFAULT_SETTINGS: GameSettings = {
  maxPlayers: 6,
  startingCash: 1500,
  auctions: true,
  doubleRentOnFullSet: true,
  holidayPot: false,
  collectRentInJail: true,
  themeId: DEFAULT_THEME,
};

/** A room's house rules and theme: the settings without the room's size, which the room keeps itself (`Room.maxPlayers`). */
export type RoomRules = Omit<GameSettings, "maxPlayers">;

/**
 * The starting cash a room's host may choose (confirmed by the owner); a
 * one-screen game may use any amount above 0.
 */
export const STARTING_CASH_CHOICES: readonly number[] = [500, 1000, 1500, 2000, 3000];

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const MAX_NAME_LENGTH = 20;

/** The longest chat message, in characters. */
export const MAX_CHAT_LENGTH = 200;
/** How many of a room's latest chat messages the server keeps for players who arrive or come back. */
export const CHAT_HISTORY = 50;

/** The longest voice message, in milliseconds. */
export const MAX_VOICE_MS = 30_000;
/** The largest voice message the server takes, in bytes (30 s of speech in a compressed format is about 100 KB). */
export const MAX_VOICE_BYTES = 400_000;
/** The audio of this many of a room's latest voice messages is kept for players who arrive or come back; older ones stay in the list without their sound. */
export const VOICE_HISTORY = 10;
/** The kinds of recording the server takes: what browsers record (Chrome and Firefox, Safari). */
export const VOICE_MIME_TYPES: readonly string[] = ["audio/webm", "audio/ogg", "audio/mp4"];

export interface PlayerColor {
  name: string;
  value: string;
}

/**
 * Player colours, on the new game screen and in online rooms: distinct from
 * each other and from the board's group colours.
 */
export const PLAYER_COLORS: readonly PlayerColor[] = [
  { name: "Red", value: "#ef4444" },
  { name: "Blue", value: "#3b82f6" },
  { name: "Green", value: "#22c55e" },
  { name: "Orange", value: "#f97316" },
  { name: "Purple", value: "#a855f7" },
  { name: "Pink", value: "#ec4899" },
  { name: "Teal", value: "#14b8a6" },
  { name: "Black", value: "#1f2937" },
];

export const JAIL_FINE = 50;

/**
 * A game is played for at most this many turns for each player who started
 * it (a game of 4 lasts 800 turns). Then it ends and the richest player wins.
 * It is there to end a game nobody can lose: two players with hotels on every
 * tile, each with more money than the other can ever take. Games that end
 * normally take far fewer (tune after playtests).
 */
export const TURN_LIMIT_PER_PLAYER = 200;

/** The lowest first bid in an auction. */
export const AUCTION_MIN_BID = 2;
/** An auction ends this long after it opens or after the last bid (the engine has no clock: the screen, or online the server, closes it). */
export const AUCTION_MS = 10_000;
/** Each bid must beat the highest bid by at least this much. */
export const AUCTION_MIN_RAISE = 2;
