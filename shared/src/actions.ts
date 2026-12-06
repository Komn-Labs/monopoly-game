/**
 * Actions (what a player asks for), events (what happened) and the result of
 * applying an action.
 */
import { BOARD_SIZE } from "./board.js";
import type { CardDeck } from "./cards.js";
import type { DiceRoll } from "./movement.js";
import type { GameState, PlayerId } from "./types.js";

/** Everything a player can ask the game to do. Later phases add more. */
export type GameAction =
  | { type: "roll" }
  | { type: "buy" }
  | { type: "decline" }
  | { type: "payJailFine" }
  | { type: "useJailCard" }
  | { type: "endTurn" }
  /** On Income Tax: pay the flat amount. */
  | { type: "payTaxFlat" }
  /** On Income Tax: pay the percent of your income this round. */
  | { type: "payTaxPercent" }
  /** Build one house on a tile (or a hotel, on a tile with 4 houses). */
  | { type: "build"; tileIndex: number }
  /** Sell one house back to the bank (a hotel goes back to 4 houses). */
  | { type: "sellBuilding"; tileIndex: number }
  /** Mortgage a tile to the bank for half its price. */
  | { type: "mortgage"; tileIndex: number }
  /** Pay off a tile's mortgage (55% of its price). */
  | { type: "unmortgage"; tileIndex: number }
  /** Bid `amount` for the tile being auctioned. Any player still in the game may bid, on or off their turn. */
  | { type: "bid"; amount: number }
  /**
   * End the auction: the highest bidder pays and gets the tile, or with no bids
   * the bank keeps it. The engine has no clock, so whoever runs the countdown
   * ("a few seconds without a new bid") sends this when it runs out.
   */
  | { type: "closeAuction" };

export type GameActionType = GameAction["type"];

/** Actions that name a tile: `{ type, tileIndex }`. */
export type TileActionType = Extract<GameAction, { tileIndex: number }>["type"];

/** Actions in an auction, open to every player still in the game, not just the current one. */
export type AuctionActionType = "bid" | "closeAuction";

/** Actions that move the turn along (roll, buy, …): just `{ type }`. */
export type TurnActionType = Exclude<GameActionType, TileActionType | AuctionActionType>;

export const TURN_ACTION_TYPES: readonly TurnActionType[] = [
  "roll",
  "buy",
  "decline",
  "payJailFine",
  "useJailCard",
  "endTurn",
  "payTaxFlat",
  "payTaxPercent",
];

export const TILE_ACTION_TYPES: readonly TileActionType[] = ["build", "sellBuilding", "mortgage", "unmortgage"];

export const AUCTION_ACTION_TYPES: readonly AuctionActionType[] = ["bid", "closeAuction"];

export const GAME_ACTION_TYPES: readonly GameActionType[] = [
  ...TURN_ACTION_TYPES,
  ...TILE_ACTION_TYPES,
  ...AUCTION_ACTION_TYPES,
];

export function isTileActionType(type: GameActionType): type is TileActionType {
  return (TILE_ACTION_TYPES as readonly string[]).includes(type);
}

export function isAuctionActionType(type: GameActionType): type is AuctionActionType {
  return (AUCTION_ACTION_TYPES as readonly string[]).includes(type);
}

export function isTurnActionType(type: GameActionType): type is TurnActionType {
  return !isTileActionType(type) && !isAuctionActionType(type);
}

/** Where money comes from or goes to: a player, the bank, or the Holiday pot. */
export type Account = PlayerId | "bank" | "pot";

export type PaymentReason =
  | "passedStart"
  | "landedOnStart"
  | "purchase"
  | "rent"
  | "tax"
  | "jailFine"
  | "card"
  | "holidayPot"
  | "building"
  | "buildingSale"
  | "mortgage"
  | "unmortgage"
  /** The winner of an auction paying the bank their bid. */
  | "auction";

export type JailReason = "threeDoubles" | "goToJailTile" | "card";

/** Why no rent was charged: the tile is mortgaged, or its owner is in jail (with that setting off). */
export type RentWaivedReason = "mortgaged" | "ownerInJail";

export type LeftJailHow = "rolledDoubles" | "paidFine" | "usedCard" | "thirdFailedRoll";

/**
 * What happened, in order. The screen uses these to animate and to write the
 * game log. Every change to anyone's cash (or the pot) has a `payment` event.
 */
export type GameEvent =
  | { type: "turnStarted"; playerId: PlayerId; turnNumber: number }
  | { type: "diceRolled"; playerId: PlayerId; dice: DiceRoll; doubles: boolean }
  /** Moved from `from` to `to`; `steps` is negative when moving backwards. */
  | { type: "moved"; playerId: PlayerId; from: number; to: number; steps: number }
  | { type: "payment"; from: Account; to: Account; amount: number; reason: PaymentReason; tileIndex?: number }
  | { type: "bought"; playerId: PlayerId; tileIndex: number; price: number }
  | { type: "declined"; playerId: PlayerId; tileIndex: number }
  /** The declined tile is up for auction (only with the `auctions` setting on); it follows `declined`. */
  | { type: "auctionStarted"; tileIndex: number }
  /** `playerId` now leads the auction for `tileIndex` with a bid of `amount`. */
  | { type: "bidPlaced"; playerId: PlayerId; tileIndex: number; amount: number }
  /** The auction ended: `playerId` owns the tile and pays `price` (a `payment` event follows). */
  | { type: "auctionWon"; playerId: PlayerId; tileIndex: number; price: number }
  /** The auction ended with no bids: the tile stays with the bank. */
  | { type: "auctionUnsold"; tileIndex: number }
  /** A house or hotel went up: `buildings` is the tile's new count (1–4 houses, 5 a hotel). */
  | { type: "built"; playerId: PlayerId; tileIndex: number; buildings: number; cost: number }
  /** A house or hotel was sold back: `buildings` is the tile's new count (a hotel leaves 4 houses). */
  | { type: "soldBuilding"; playerId: PlayerId; tileIndex: number; buildings: number; amount: number }
  /** A tile was mortgaged: the owner got `amount` and it charges no rent until unmortgaged. */
  | { type: "mortgaged"; playerId: PlayerId; tileIndex: number; amount: number }
  /** A tile's mortgage was paid off for `cost`. */
  | { type: "unmortgaged"; playerId: PlayerId; tileIndex: number; cost: number }
  | { type: "rentWaived"; playerId: PlayerId; ownerId: PlayerId; tileIndex: number; reason: RentWaivedReason }
  | { type: "drewCard"; playerId: PlayerId; deck: CardDeck; cardId: number }
  | { type: "wentToJail"; playerId: PlayerId; reason: JailReason }
  | { type: "stayedInJail"; playerId: PlayerId; failedRolls: number }
  | { type: "leftJail"; playerId: PlayerId; how: LeftJailHow }
  /** Landed on Holiday: the turn ends; without doubles the player's next turn will be skipped too. */
  | { type: "wentOnHoliday"; playerId: PlayerId; missesNextTurn: boolean }
  /** The player's turn was skipped (they were on holiday). */
  | { type: "turnSkipped"; playerId: PlayerId };

/** Why an action was refused. */
export type RejectionCode =
  /** Not a known action (for example a malformed message from the network). */
  | "invalidAction"
  | "gameOver"
  | "unknownPlayer"
  | "bankrupt"
  | "notYourTurn"
  /** The game is waiting for something else, e.g. buying when nothing is for sale. */
  | "wrongStage"
  /** The rules don't allow it right now, e.g. paying a jail fine when not in jail. */
  | "notAllowed";

export type ActionResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; code: RejectionCode; reason: string };

/**
 * Checks untrusted input (e.g. from the network) is a known action, that
 * a tile action names a tile on the board, and that a bid is a whole number.
 */
export function isGameAction(value: unknown): value is GameAction {
  if (typeof value !== "object" || value === null) return false;
  const { type, tileIndex, amount } = value as { type?: unknown; tileIndex?: unknown; amount?: unknown };
  if (typeof type !== "string" || !(GAME_ACTION_TYPES as readonly string[]).includes(type)) return false;
  if (type === "bid") return typeof amount === "number" && Number.isSafeInteger(amount);
  if (!isTileActionType(type as GameActionType)) return true;
  return typeof tileIndex === "number" && Number.isInteger(tileIndex) && tileIndex >= 0 && tileIndex < BOARD_SIZE;
}
