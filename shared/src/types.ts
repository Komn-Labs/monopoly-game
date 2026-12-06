/**
 * The game state model: everything needed to describe a game in progress.
 *
 * The state is plain data (no classes or functions), so it can be copied,
 * sent over the network and saved as JSON. Rules never change a state in
 * place; they return a new one.
 */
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
  bankrupt: boolean;
}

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

/** A trade offer: `from` gives `give` and gets `get` from `to`. */
export interface TradeOffer {
  from: PlayerId;
  to: PlayerId;
  give: TradeSide;
  get: TradeSide;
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
  /**
   * A trade offer is open: the player it is made to answers (accept, decline or
   * counter) and the player who made it may cancel. Nothing else happens until
   * then, so the offer can't go stale. Afterwards the turn waits for `resume`.
   */
  | { type: "trade"; offer: TradeOffer; resume: "awaitingRoll" | "awaitingEndTurn" }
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
  winnerId: PlayerId | null;
  /**
   * The game's random number generator (dice, card shuffles).
   * SECRET: anyone who sees it can predict every future roll. The server must
   * remove it before sending the state to players.
   */
  rng: RngState;
  /**
   * Card ids (positions in `CARDS[deck]`) in draw order: the first is drawn
   * next, and drawn cards go to the bottom. A held jail card is out of its deck.
   * SECRET for the same reason as `rng`: it reveals the next cards.
   */
  decks: Record<CardDeck, number[]>;
}
