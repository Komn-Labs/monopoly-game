/** Room settings. The room host will be able to change these in the lobby. */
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
}

export const DEFAULT_SETTINGS: GameSettings = {
  maxPlayers: 6,
  startingCash: 1500,
  auctions: true,
  doubleRentOnFullSet: true,
  holidayPot: false,
  collectRentInJail: true,
};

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
