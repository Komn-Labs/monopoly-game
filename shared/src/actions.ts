/**
 * Actions (what a player asks for), events (what happened) and the result of
 * applying an action.
 */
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
  | { type: "endTurn" };

export type GameActionType = GameAction["type"];

export const GAME_ACTION_TYPES: readonly GameActionType[] = [
  "roll",
  "buy",
  "decline",
  "payJailFine",
  "useJailCard",
  "endTurn",
];

/** Where money comes from or goes to: a player, the bank, or the Holiday pot. */
export type Account = PlayerId | "bank" | "pot";

export type PaymentReason = "passedStart" | "purchase" | "rent" | "tax" | "jailFine" | "card" | "holidayPot";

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
  | { type: "rentWaived"; playerId: PlayerId; ownerId: PlayerId; tileIndex: number; reason: RentWaivedReason }
  | { type: "drewCard"; playerId: PlayerId; deck: CardDeck; cardId: number }
  | { type: "wentToJail"; playerId: PlayerId; reason: JailReason }
  | { type: "stayedInJail"; playerId: PlayerId; failedRolls: number }
  | { type: "leftJail"; playerId: PlayerId; how: LeftJailHow };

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

/** Checks untrusted input (e.g. from the network) is a known action. */
export function isGameAction(value: unknown): value is GameAction {
  if (typeof value !== "object" || value === null) return false;
  const { type } = value as { type?: unknown };
  return typeof type === "string" && (GAME_ACTION_TYPES as readonly string[]).includes(type);
}
