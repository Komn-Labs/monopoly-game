/**
 * The single entry point for changing a game: `applyAction(state, playerId, action)`.
 *
 * It never changes the state it is given. It checks the action, applies the
 * matching rule to a copy, and returns the new state plus events describing
 * what happened, or a rejection with a reason.
 */
import {
  isGameAction,
  isTileActionType,
  type ActionResult,
  type GameAction,
  type GameActionType,
  type GameEvent,
  type RejectionCode,
  type TileActionType,
} from "./actions.js";
import { BOARD } from "./board.js";
import { clonePlain } from "./clone.js";
import { JAIL_FINE } from "./config.js";
import { bid, checkBid, closeAuction, minimumBid, pendingAuction } from "./rules/auction.js";
import {
  acceptTrade,
  cancelTrade,
  checkAccept,
  checkAnswer,
  checkCancel,
  checkCounter,
  checkOffer,
  counterTrade,
  declineTrade,
  emptySide,
  offerTrade,
  pendingTrade,
  probeOffer,
  tradePartners,
} from "./rules/trade.js";
import { build, checkBuild, checkSellBuilding, sellBuilding } from "./rules/building.js";
import { buy, checkBuy, decline, pendingPurchase } from "./rules/buying.js";
import { checkMortgage, checkUnmortgage, mortgage, unmortgage } from "./rules/mortgage.js";
import { payJailFine, useJailCard } from "./rules/jail.js";
import { roll } from "./rules/roll.js";
import { payChosenTax, pendingTax } from "./rules/tax.js";
import { endTurn } from "./rules/turn.js";
import type { GameState, Player, PlayerId, TurnStage } from "./types.js";

type StageType = TurnStage["type"];

interface ActionRule<A extends GameAction> {
  /** Turn stages in which this action can be used. */
  stages: readonly StageType[];
  /** Who may take it: the current player (the default), or any player still in the game. */
  anyPlayer?: boolean;
  /** Extra rule checks. Return a reason if the action isn't allowed right now. */
  check?: (state: GameState, player: Player, action: A) => string | null;
  /** Applies the action to `draft` (a private copy, safe to change) and returns what happened. */
  run: (draft: GameState, player: Player, action: A) => GameEvent[];
}

type ActionRules = { [K in GameActionType]: ActionRule<Extract<GameAction, { type: K }>> };

const RULES: ActionRules = {
  roll: {
    stages: ["awaitingRoll"],
    run: (draft, player) => roll(draft, player),
  },
  buy: {
    stages: ["awaitingBuyDecision"],
    check: (state, player) => checkBuy(state, player),
    run: (draft, player) => buy(draft, player),
  },
  decline: {
    stages: ["awaitingBuyDecision"],
    check: (state) => (pendingPurchase(state) ? null : "There is nothing to decline"),
    run: (draft, player) => decline(draft, player),
  },
  payJailFine: {
    stages: ["awaitingRoll"],
    check: (_state, player) => {
      if (!player.inJail) return "You are not in jail";
      if (player.cash < JAIL_FINE) return `You need $${JAIL_FINE} to pay the fine`;
      return null;
    },
    run: (draft, player) => payJailFine(draft, player),
  },
  useJailCard: {
    stages: ["awaitingRoll"],
    check: (_state, player) => {
      if (!player.inJail) return "You are not in jail";
      if (player.jailCards.length === 0) return "You have no get out of jail card";
      return null;
    },
    run: (draft, player) => useJailCard(draft, player),
  },
  endTurn: {
    stages: ["awaitingEndTurn"],
    run: (draft) => endTurn(draft),
  },
  payTaxFlat: {
    stages: ["awaitingTaxChoice"],
    check: (state) => (pendingTax(state) ? null : "There is no tax to pay"),
    run: (draft, player) => payChosenTax(draft, player, "flat"),
  },
  payTaxPercent: {
    stages: ["awaitingTaxChoice"],
    check: (state) => (pendingTax(state)?.percent !== undefined ? null : "This tax has no percent to choose"),
    run: (draft, player) => payChosenTax(draft, player, "percent"),
  },
  build: {
    stages: ["awaitingRoll", "awaitingEndTurn"],
    check: (state, player, action) => checkBuild(state, player, action.tileIndex),
    run: (draft, player, action) => build(draft, player, action.tileIndex),
  },
  sellBuilding: {
    stages: ["awaitingRoll", "awaitingEndTurn"],
    check: (state, player, action) => checkSellBuilding(state, player, action.tileIndex),
    run: (draft, player, action) => sellBuilding(draft, player, action.tileIndex),
  },
  mortgage: {
    stages: ["awaitingRoll", "awaitingEndTurn"],
    check: (state, player, action) => checkMortgage(state, player, action.tileIndex),
    run: (draft, player, action) => mortgage(draft, player, action.tileIndex),
  },
  unmortgage: {
    stages: ["awaitingRoll", "awaitingEndTurn"],
    check: (state, player, action) => checkUnmortgage(state, player, action.tileIndex),
    run: (draft, player, action) => unmortgage(draft, player, action.tileIndex),
  },
  bid: {
    stages: ["auction"],
    anyPlayer: true,
    check: (state, player, action) => checkBid(state, player, action.amount),
    run: (draft, player, action) => bid(draft, player, action.amount),
  },
  closeAuction: {
    stages: ["auction"],
    anyPlayer: true,
    check: (state) => (pendingAuction(state) ? null : "There is no auction to close"),
    run: (draft) => closeAuction(draft),
  },
  offerTrade: {
    stages: ["awaitingRoll", "awaitingEndTurn"],
    check: (state, player, action) => checkOffer(state, player.id, action.to, action.give, action.get),
    run: (draft, player, action) => offerTrade(draft, player, action.to, action.give, action.get),
  },
  acceptTrade: {
    stages: ["trade"],
    anyPlayer: true,
    check: (state, player) => checkAccept(state, player),
    run: (draft) => acceptTrade(draft),
  },
  declineTrade: {
    stages: ["trade"],
    anyPlayer: true,
    check: (state, player) => checkAnswer(state, player),
    run: (draft) => declineTrade(draft),
  },
  cancelTrade: {
    stages: ["trade"],
    anyPlayer: true,
    check: (state, player) => checkCancel(state, player),
    run: (draft) => cancelTrade(draft),
  },
  counterTrade: {
    stages: ["trade"],
    anyPlayer: true,
    check: (state, player, action) => checkCounter(state, player, action.give, action.get),
    run: (draft, player, action) => counterTrade(draft, player, action.give, action.get),
  },
};

const ACTION_LABELS: Record<GameActionType, string> = {
  roll: "roll the dice",
  buy: "buy",
  decline: "decline",
  payJailFine: "pay the jail fine",
  useJailCard: "use a jail card",
  endTurn: "end your turn",
  payTaxFlat: "pay the flat tax",
  payTaxPercent: "pay the tax as a percent",
  build: "build",
  sellBuilding: "sell a building",
  mortgage: "mortgage",
  unmortgage: "unmortgage",
  bid: "bid",
  closeAuction: "close the auction",
  offerTrade: "offer a trade",
  acceptTrade: "accept the trade",
  declineTrade: "decline the trade",
  cancelTrade: "cancel the trade",
  counterTrade: "answer the trade with an offer of your own",
};

const STAGE_LABELS: Record<StageType, string> = {
  awaitingRoll: "the dice to be rolled",
  awaitingBuyDecision: "a decision to buy or decline",
  awaitingTaxChoice: "a choice of how to pay the tax",
  auction: "the auction to finish",
  trade: "an answer to a trade offer",
  awaitingEndTurn: "the turn to end",
};

type Rejection = { ok: false; code: RejectionCode; reason: string };

const reject = (code: RejectionCode, reason: string): Rejection => ({ ok: false, code, reason });

/** Checks whether `playerId` may take `action` now. Returns the rejection, or null if allowed. */
function validate(state: GameState, playerId: PlayerId, action: GameAction): Rejection | null {
  if (state.status === "finished") return reject("gameOver", "The game is over");

  const player = state.players.find((p) => p.id === playerId);
  if (!player) return reject("unknownPlayer", "You are not a player in this game");
  if (player.bankrupt) return reject("bankrupt", "You are bankrupt and out of the game");

  const rule = RULES[action.type] as ActionRule<GameAction>;
  const current = state.players[state.currentPlayerIndex];
  if (!rule.anyPlayer && current?.id !== playerId) {
    return reject("notYourTurn", `It's ${current?.name ?? "someone else"}'s turn`);
  }

  if (!rule.stages.includes(state.turn.stage.type)) {
    return reject(
      "wrongStage",
      `You can't ${ACTION_LABELS[action.type]} now: the game is waiting for ${STAGE_LABELS[state.turn.stage.type]}`,
    );
  }

  const problem = rule.check?.(state, player, action);
  if (problem) return reject("notAllowed", problem);
  return null;
}

/**
 * Apply one player's action. `action` may come from the network, so it is
 * checked even though its type says GameAction.
 */
export function applyAction(state: GameState, playerId: PlayerId, action: GameAction): ActionResult {
  if (!isGameAction(action)) return reject("invalidAction", "Unknown action");

  const rejection = validate(state, playerId, action);
  if (rejection) return rejection;

  const draft = clonePlain(state);
  const player = draft.players.find((p) => p.id === playerId)!;
  const rule = RULES[action.type] as ActionRule<GameAction>;
  const events = rule.run(draft, player, action);
  return { ok: true, state: draft, events };
}

/**
 * Why `playerId` can't take `action` right now, or null if they can. Runs the
 * same checks as `applyAction` without applying anything, so a screen can
 * explain a disabled button in the engine's own words.
 */
export function actionRejection(
  state: GameState,
  playerId: PlayerId,
  action: GameAction,
): { code: RejectionCode; reason: string } | null {
  if (!isGameAction(action)) return { code: "invalidAction", reason: "Unknown action" };
  const rejection = validate(state, playerId, action);
  return rejection && { code: rejection.code, reason: rejection.reason };
}

/**
 * The actions `playerId` could take right now, e.g. to decide which buttons to
 * show. A tile action (such as `build`) is listed when it is allowed on at
 * least one tile; `actionTiles` says which.
 */
export function availableActions(state: GameState, playerId: PlayerId): GameActionType[] {
  return (Object.keys(RULES) as GameActionType[]).filter((type) =>
    isTileActionType(type)
      ? actionTiles(state, playerId, type).length > 0
      : validate(state, playerId, probe(state, playerId, type)) === null,
  );
}

/**
 * An action of this type to test with `validate`: a bid is tried at the lowest
 * amount allowed; an offer or counter-offer is the smallest one that could be
 * made to the next player (or the player being answered).
 */
function probe(state: GameState, playerId: PlayerId, type: GameActionType): GameAction {
  if (type === "bid") return { type, amount: minimumBid(state) ?? 0 };
  if (type === "offerTrade") {
    const candidates = tradePartners(state, playerId).map((p) => ({
      type: "offerTrade" as const,
      to: p.id,
      ...probeOffer(state, playerId, p.id),
    }));
    const valid = candidates.find((c) => checkOffer(state, playerId, c.to, c.give, c.get) === null);
    return valid ?? candidates[0] ?? { type: "offerTrade", to: "", give: emptySide(), get: emptySide() };
  }
  if (type === "counterTrade") {
    const to = pendingTrade(state)?.offer.from ?? "";
    return { type, ...probeOffer(state, playerId, to) };
  }
  return { type } as GameAction;
}

/** The tiles on which `playerId` could take a tile action (such as `build`) right now, in board order. */
export function actionTiles(state: GameState, playerId: PlayerId, type: TileActionType): number[] {
  return BOARD.filter((tile) => validate(state, playerId, { type, tileIndex: tile.index }) === null).map(
    (tile) => tile.index,
  );
}
