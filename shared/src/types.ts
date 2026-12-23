/**
 * The game state model: everything needed to describe a game in progress.
 *
 * The state is plain data (no classes or functions), so it can be copied,
 * sent over the network and saved as JSON. Rules never change a state in
 * place; they return a new one.
 */
import type { Account, PaymentReason } from "./actions.js";
import type { CardDeck } from "./cards.js";
import type { GameSettings } from "./config.js";
import type { DiceRoll } from "./movement.js";
import type { RngState } from "./rng.js";

export type PlayerId = string;

export interface Player {
  id: PlayerId;
  name: string;
  color: string;
  cash: number;
  /** Index of the board tile the player is on (0 = Start). */
  position: number;
  inJail: boolean;
  /** Failed rolls for doubles during this stay in jail (0–3). */
  jailTurns: number;
  /** "Get out of jail" cards the player is holding, by the deck each came from. */
  jailCards: CardDeck[];
  /** Landed on Holiday: their next turn is skipped (then this goes back to false). */
  onHoliday: boolean;
  /**
   * Money received since the end of the player's last turn (one full round):
   * Start bonuses, rent, cards, the Holiday pot, building sales; not mortgage
   * loans. Income Tax can be 10% of it.
   */
  incomeThisRound: number;
  /** Out of the game: went bankrupt, or was removed (then `removed` says why). */
  bankrupt: boolean;
  /** Online only: why the server took the player out of the game, or null. */
  removed: RemovalReason | null;
  /**
   * A computer player. Only two things read this: the screen (it marks the
   * player) and the "only bots left" ending (`endIfOnlyBots`). No other rule
   * may (docs/BOTS.md, section 3).
   */
  bot?: true;
}

/**
 * Why a player is taken out of an online game (SPEC.md Part 2, C2): they
 * pressed Leave game, lost the connection and didn't come back in time, didn't
 * play on their turn in time, or all the others voted to kick them.
 */
export type RemovalReason = "left" | "disconnected" | "idle" | "kicked";

export const REMOVAL_REASONS: readonly RemovalReason[] = ["left", "disconnected", "idle", "kicked"];

/**
 * The vote to kick the player whose turn it is, open once the server has seen
 * them not play for a while (`openKick`). Every other player still in the game
 * must agree. A move of theirs, or the end of their turn, closes it.
 */
export interface KickVote {
  /** The player being voted on: whoever's turn it is. */
  playerId: PlayerId;
  /** The turn the vote belongs to. */
  turn: number;
  /** Players who agreed, in the order they voted. */
  votes: PlayerId[];
}

/**
 * Who sends the server's own moves online (removing a player, closing an
 * auction): never a player's id, and only the server can send as it.
 */
export const SERVER_ID = "server";

/** State of one ownable tile (property, station or utility). */
export interface PropertyState {
  owner: PlayerId | null;
  /** 0–4 houses, or 5 for a hotel. Always 0 for stations and utilities. */
  buildings: number;
  mortgaged: boolean;
}

/** What one player puts into a trade. */
export interface TradeSide {
  /** Cash handed over (0 or more). */
  cash: number;
  /** Tile indexes handed over: properties, stations and utilities the giver owns. */
  tiles: number[];
  /** How many "get out of jail" cards are handed over. */
  jailCards: number;
}

/** A trade offer waiting for its answer: `from` gives `give` and gets `get` from `to`. */
export interface TradeOffer {
  /** Counts up through the game; answers name the offer by it. */
  id: number;
  from: PlayerId;
  to: PlayerId;
  give: TradeSide;
  get: TradeSide;
}

/** Money a player couldn't pay in full: what `from` still owes `to`. */
export interface Debt {
  from: PlayerId;
  /** The player who is owed, or the bank or Holiday pot. */
  to: Account;
  /** What is still to be paid (above 0). */
  amount: number;
  /** What the charge was for; the payments that settle it carry the same reason. */
  reason: PaymentReason;
  tileIndex?: number;
}

/** What the game is waiting for from the current player. Later steps add more. */
export type TurnStage =
  | { type: "awaitingRoll" }
  | { type: "awaitingBuyDecision"; tileIndex: number }
  /** On a tax tile with a choice (Income Tax): pay the flat amount or the percent. */
  | { type: "awaitingTaxChoice"; tileIndex: number }
  /**
   * The tile the current player declined is up for auction: anyone still in the
   * game may bid until `closeAuction`. `highBid` is 0 and `highBidderId` null
   * until the first bid.
   */
  | { type: "auction"; tileIndex: number; highBid: number; highBidderId: PlayerId | null }
  | { type: "awaitingEndTurn" };

export interface TurnState {
  /** Starts at 1 and goes up each time the turn passes to the next player. */
  number: number;
  /** Doubles rolled in a row this turn; the third one sends the player to jail. */
  doublesCount: number;
  lastRoll: DiceRoll | null;
  /**
   * Whether the player rolls again once this move is dealt with: true after
   * doubles, except doubles that got the player out of jail.
   */
  rollAgain: boolean;
  stage: TurnStage;
}

export type GameStatus = "playing" | "finished";

/** Everyone's estimated chance of winning at one moment: one number (0 to 1) per player, in player order. */
export interface ChancePoint {
  turn: number;
  chances: number[];
}

export interface GameState {
  status: GameStatus;
  settings: GameSettings;
  /** In turn order. Bankrupt players stay in the list, marked as bankrupt. */
  players: Player[];
  /** Index into `players` of whoever's turn it is. */
  currentPlayerIndex: number;
  turn: TurnState;
  /** One entry for every ownable tile, keyed by tile index. */
  properties: Record<number, PropertyState>;
  /** Money waiting on the Holiday tile (only used when the `holidayPot` setting is on). */
  holidayPot: number;
  /**
   * Trade offers waiting for an answer, oldest first. They don't stop the game;
   * each one is always possible, because one that stops being so is cancelled.
   */
  offers: TradeOffer[];
  /** The id the next offer gets. */
  nextOfferId: number;
  /**
   * Unpaid money, oldest first. A player who owes has no cash: what they get
   * goes to their debts at once.
   */
  debts: Debt[];
  /** Online only: the vote to kick the current player, while one is open. */
  kick: KickVote | null;
  /** Set once the game is finished: the last player left. */
  winnerId: PlayerId | null;
  /** Players who have gone bankrupt, the first to go out first. */
  outOrder: PlayerId[];
  /** One point when the game is created, one at each turn's start and one when it ends. */
  history: ChancePoint[];
  /**
   * The game's random number generator (dice, card picks).
   * SECRET: anyone who sees it can predict every future roll. The server must
   * remove it before sending the state to players.
   */
  rng: RngState;
  /**
   * Per deck, the card ids (positions in `CARDS[deck]`) not yet drawn this
   * round, lowest first. A card is picked from them at random as it is drawn;
   * when none are left, the next draw starts a new round with every card
   * except a held jail card. Not secret: it tells which cards are left, not
   * which comes next.
   */
  decks: Record<CardDeck, number[]>;
}
