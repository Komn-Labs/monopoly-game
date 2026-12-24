/**
 * Actions (what a player asks for), events (what happened) and the result of
 * applying an action.
 */
import { BOARD_SIZE } from "./board.js";
import type { CardDeck } from "./cards.js";
import type { DiceRoll } from "./movement.js";
import { REMOVAL_REASONS, type GameState, type PlayerId, type RemovalReason, type TradeSide } from "./types.js";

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
  /** Leave the game, on your own turn. Owing a player, only once nothing is left to sell or mortgage. */
  | { type: "declareBankruptcy" }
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
   * Offer a trade to another player: you give `give` and get `get`. Only on your
   * own turn, before rolling or after moving. The offer waits for its answer
   * while the game goes on.
   */
  | { type: "offerTrade"; to: PlayerId; give: TradeSide; get: TradeSide }
  /** Accept an offer made to you: both sides are handed over at once. On anyone's turn, but not during an auction. */
  | { type: "acceptTrade"; offerId: number }
  /** Turn down an offer made to you. */
  | { type: "declineTrade"; offerId: number }
  /** Withdraw an offer you made. */
  | { type: "cancelTrade"; offerId: number }
  /** Answer an offer made to you with a new one the other way round: you give `give` and get `get`. */
  | { type: "counterTrade"; offerId: number; give: TradeSide; get: TradeSide }
  /**
   * End the auction: the highest bidder pays and gets the tile, or with no bids
   * the bank keeps it. The engine has no clock, so whoever runs the countdown
   * ("a few seconds without a new bid") sends this when it runs out: on one
   * screen the screen, online the server (`SERVER_ID`).
   */
  | { type: "closeAuction" }
  /**
   * Online, sent by the server only (`SERVER_ID`): take a player out of the
   * game, at any time. Their property goes back to the bank, as in a
   * bankruptcy to the bank; if it was their turn, it passes.
   */
  | { type: "removePlayer"; playerId: PlayerId; reason: RemovalReason }
  /**
   * Online, sent by the server only (`SERVER_ID`): the player whose turn it is
   * has not played for 30 s, so the others may vote to kick them.
   */
  | { type: "openKick"; playerId: PlayerId }
  /**
   * Agree to kick the player whose turn it is, once the vote is open. Any
   * other player still in the game may; when every one of them has, the
   * player is removed (reason `kicked`).
   */
  | { type: "voteKick" };

export type GameActionType = GameAction["type"];

/** Actions that name a tile: `{ type, tileIndex }`. */
export type TileActionType = Extract<GameAction, { tileIndex: number }>["type"];

/** Actions in an auction, open to every player still in the game, not just the current one. */
export type AuctionActionType = "bid" | "closeAuction";

/** Actions about a trade offer: making, answering and withdrawing one. */
export type TradeActionType = "offerTrade" | "acceptTrade" | "declineTrade" | "cancelTrade" | "counterTrade";

/** Actions that name a waiting offer: `{ type, offerId }`. */
export type OfferActionType = Extract<GameAction, { offerId: number }>["type"];

/** Actions only the server sends (as `SERVER_ID`), never a player. */
export type ServerActionType = "removePlayer" | "openKick";

/** Actions in the vote to kick an idle player, open to every other player still in the game. */
export type KickActionType = "voteKick";

/** Actions that move the turn along (roll, buy, …): just `{ type }`. */
export type TurnActionType = Exclude<
  GameActionType,
  TileActionType | AuctionActionType | TradeActionType | ServerActionType | KickActionType
>;

export const TURN_ACTION_TYPES: readonly TurnActionType[] = [
  "roll",
  "buy",
  "decline",
  "payJailFine",
  "useJailCard",
  "endTurn",
  "payTaxFlat",
  "payTaxPercent",
  "declareBankruptcy",
];

export const TILE_ACTION_TYPES: readonly TileActionType[] = ["build", "sellBuilding", "mortgage", "unmortgage"];

export const AUCTION_ACTION_TYPES: readonly AuctionActionType[] = ["bid", "closeAuction"];

export const TRADE_ACTION_TYPES: readonly TradeActionType[] = [
  "offerTrade",
  "acceptTrade",
  "declineTrade",
  "cancelTrade",
  "counterTrade",
];

export const OFFER_ACTION_TYPES: readonly OfferActionType[] = [
  "acceptTrade",
  "declineTrade",
  "cancelTrade",
  "counterTrade",
];

export const SERVER_ACTION_TYPES: readonly ServerActionType[] = ["removePlayer", "openKick"];

export const KICK_ACTION_TYPES: readonly KickActionType[] = ["voteKick"];

export const GAME_ACTION_TYPES: readonly GameActionType[] = [
  ...TURN_ACTION_TYPES,
  ...TILE_ACTION_TYPES,
  ...AUCTION_ACTION_TYPES,
  ...TRADE_ACTION_TYPES,
  ...SERVER_ACTION_TYPES,
  ...KICK_ACTION_TYPES,
];

export function isTileActionType(type: GameActionType): type is TileActionType {
  return (TILE_ACTION_TYPES as readonly string[]).includes(type);
}

export function isAuctionActionType(type: GameActionType): type is AuctionActionType {
  return (AUCTION_ACTION_TYPES as readonly string[]).includes(type);
}

export function isTradeActionType(type: GameActionType): type is TradeActionType {
  return (TRADE_ACTION_TYPES as readonly string[]).includes(type);
}

export function isOfferActionType(type: GameActionType): type is OfferActionType {
  return (OFFER_ACTION_TYPES as readonly string[]).includes(type);
}

export function isServerActionType(type: GameActionType): type is ServerActionType {
  return (SERVER_ACTION_TYPES as readonly string[]).includes(type);
}

export function isKickActionType(type: GameActionType): type is KickActionType {
  return (KICK_ACTION_TYPES as readonly string[]).includes(type);
}

export function isTurnActionType(type: GameActionType): type is TurnActionType {
  return (
    !isTileActionType(type) &&
    !isAuctionActionType(type) &&
    !isTradeActionType(type) &&
    !isServerActionType(type) &&
    !isKickActionType(type)
  );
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
  | "auction"
  /** Cash handed over in an accepted trade (not income for Income Tax). */
  | "trade"
  /** A player leaving the game (bankrupt, or removed online) hands their cash to the bank. */
  | "bankruptcy";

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
  /** Money moved. With `debt` it pays off (part of) what `from` already owed `to` for `reason`. */
  | { type: "payment"; from: Account; to: Account; amount: number; reason: PaymentReason; tileIndex?: number; debt?: true }
  /**
   * `from` couldn't pay in full and now owes `to` this much. It follows the
   * `payment` of what they could pay, if they had anything.
   */
  | { type: "debtOwed"; from: PlayerId; to: Account; amount: number; reason: PaymentReason; tileIndex?: number }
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
  /** `from` offered `to` a trade: `from` gives `give` and gets `get`. It now waits as offer `offerId`. */
  | { type: "tradeOffered"; offerId: number; from: PlayerId; to: PlayerId; give: TradeSide; get: TradeSide }
  /**
   * `from` answered offer `replaces` with a new one the other way round, offer
   * `offerId`: `from` gives `give` and gets `get` from `to`.
   */
  | { type: "tradeCountered"; offerId: number; replaces: number; from: PlayerId; to: PlayerId; give: TradeSide; get: TradeSide }
  /** The offer was accepted: everything changed hands at once (the cash payments follow). */
  | { type: "tradeAccepted"; offerId: number; from: PlayerId; to: PlayerId; give: TradeSide; get: TradeSide }
  /** `to` turned `from`'s offer down. */
  | { type: "tradeDeclined"; offerId: number; from: PlayerId; to: PlayerId }
  /**
   * `from`'s offer to `to` is gone: they withdrew it, or, with a `reason`, it
   * was cancelled automatically because it could no longer be made.
   */
  | { type: "tradeCancelled"; offerId: number; from: PlayerId; to: PlayerId; reason?: string }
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
  | { type: "turnSkipped"; playerId: PlayerId }
  /**
   * The player left the game. Their `tiles` went to `creditorId` (mortgages
   * kept), or with null back to the bank, unowned and with no houses. Their
   * jail cards are cancelled (back in the decks from their next round), and
   * debts from and to them are gone.
   */
  | { type: "wentBankrupt"; playerId: PlayerId; creditorId: PlayerId | null; tiles: number[] }
  /**
   * Online, the server took the player out of the game (`reason`): their cash
   * and `tiles` went back to the bank, and if it was their turn it passed.
   */
  | { type: "playerRemoved"; playerId: PlayerId; reason: RemovalReason; tiles: number[] }
  /** Online: the server opened the vote to kick `playerId`, who has not played for a while. */
  | { type: "kickOpened"; playerId: PlayerId }
  /** The player being voted on played, so the vote to kick them is closed with nobody removed. */
  | { type: "kickClosed"; playerId: PlayerId }
  /**
   * `voterId` agreed to kick `targetId`: `votes` of the `needed` players
   * (every other player still in the game) have now agreed. When they all
   * have, a `playerRemoved` follows.
   */
  | { type: "kickVoted"; voterId: PlayerId; targetId: PlayerId; votes: number; needed: number }
  /**
   * The turn limit was reached (`turns` turns were played): the game ends and
   * the richest player wins. A `gameOver` follows at once.
   */
  | { type: "turnLimitReached"; turns: number }
  /**
   * Every player still in the game is a computer player (the last person went
   * bankrupt or left): the game ends and the richest wins. A `gameOver` follows
   * at once.
   */
  | { type: "onlyBotsLeft" }
  /**
   * The game is over and `winnerId` won: the last player left (it follows the
   * `wentBankrupt` or `playerRemoved` that ended it) or, after a
   * `turnLimitReached`, the richest.
   */
  | { type: "gameOver"; winnerId: PlayerId };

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

/** A player's id is a short text: anything longer names nobody. */
const isId = (value: unknown): value is PlayerId => typeof value === "string" && value.length <= 100;

/** Whether `value` looks like a trade side: whole numbers, and tiles that are on the board. */
function isTradeSide(value: unknown): value is TradeSide {
  if (typeof value !== "object" || value === null) return false;
  const { cash, tiles, jailCards } = value as { cash?: unknown; tiles?: unknown; jailCards?: unknown };
  return (
    typeof cash === "number" &&
    Number.isSafeInteger(cash) &&
    Array.isArray(tiles) &&
    tiles.length <= BOARD_SIZE &&
    tiles.every((t) => typeof t === "number" && Number.isInteger(t) && t >= 0 && t < BOARD_SIZE) &&
    typeof jailCards === "number" &&
    Number.isSafeInteger(jailCards)
  );
}

/**
 * Checks untrusted input (e.g. from the network) is a known action, that
 * a tile action names a tile on the board, that a bid is a whole number, that
 * an answer names an offer, and that a trade has whole amounts and tiles on the
 * board.
 */
export function isGameAction(value: unknown): value is GameAction {
  if (typeof value !== "object" || value === null) return false;
  const { type, tileIndex, amount } = value as { type?: unknown; tileIndex?: unknown; amount?: unknown };
  if (typeof type !== "string" || !(GAME_ACTION_TYPES as readonly string[]).includes(type)) return false;
  if (type === "bid") return typeof amount === "number" && Number.isSafeInteger(amount);
  if (type === "removePlayer") {
    const { playerId, reason } = value as { playerId?: unknown; reason?: unknown };
    return isId(playerId) && (REMOVAL_REASONS as readonly unknown[]).includes(reason);
  }
  if (type === "openKick") return isId((value as { playerId?: unknown }).playerId);
  if (type === "offerTrade") {
    const { to, give, get } = value as { to?: unknown; give?: unknown; get?: unknown };
    return isId(to) && isTradeSide(give) && isTradeSide(get);
  }
  if (isOfferActionType(type as GameActionType)) {
    const { offerId, give, get } = value as { offerId?: unknown; give?: unknown; get?: unknown };
    if (typeof offerId !== "number" || !Number.isSafeInteger(offerId)) return false;
    return type !== "counterTrade" || (isTradeSide(give) && isTradeSide(get));
  }
  if (!isTileActionType(type as GameActionType)) return true;
  return typeof tileIndex === "number" && Number.isInteger(tileIndex) && tileIndex >= 0 && tileIndex < BOARD_SIZE;
}

const plainSide = ({ cash, tiles, jailCards }: TradeSide): TradeSide => ({ cash, tiles: [...tiles], jailCards });

/**
 * The action with only the fields its type has. `isGameAction` lets others
 * pass, and the server keeps and saves every move: a sender mustn't be able to
 * fill its memory with them.
 */
export function plainAction(action: GameAction): GameAction {
  switch (action.type) {
    case "bid":
      return { type: action.type, amount: action.amount };
    case "build":
    case "sellBuilding":
    case "mortgage":
    case "unmortgage":
      return { type: action.type, tileIndex: action.tileIndex };
    case "offerTrade":
      return { type: action.type, to: action.to, give: plainSide(action.give), get: plainSide(action.get) };
    case "counterTrade":
      return { type: action.type, offerId: action.offerId, give: plainSide(action.give), get: plainSide(action.get) };
    case "acceptTrade":
    case "declineTrade":
    case "cancelTrade":
      return { type: action.type, offerId: action.offerId };
    case "removePlayer":
      return { type: action.type, playerId: action.playerId, reason: action.reason };
    case "openKick":
      return { type: action.type, playerId: action.playerId };
    default:
      // A new action with fields of its own is a type error here until it has a case.
      return { type: action.type };
  }
}
