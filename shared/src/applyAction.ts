/**
 * The single entry point for changing a game: `applyAction(state, playerId, action)`.
 *
 * It never changes the state it is given. It checks the action, applies the
 * matching rule to a copy, and returns the new state plus events describing
 * what happened, or a rejection with a reason.
 */
import {
  isGameAction,
  isOfferActionType,
  isServerActionType,
  isTileActionType,
  type ActionResult,
  type GameAction,
  type GameActionType,
  type GameEvent,
  type OfferActionType,
  type RejectionCode,
  type ServerActionType,
  type TileActionType,
} from "./actions.js";
import { BOARD } from "./board.js";
import { clonePlain } from "./clone.js";
import { JAIL_FINE } from "./config.js";
import { bid, checkBid, closeAuction, minimumBid, pendingAuction } from "./rules/auction.js";
import {
  acceptTrade,
  cancelImpossibleOffers,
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
  probeOffer,
} from "./rules/trade.js";
import { checkBankruptcy, checkRemoval, declareBankruptcy, removePlayer } from "./rules/bankruptcy.js";
import { build, checkBuild, checkSellBuilding, sellBuilding } from "./rules/building.js";
import { amountOwed, canRaiseMoney, mustPayFirst } from "./rules/debt.js";
import { buy, checkBuy, decline, pendingPurchase } from "./rules/buying.js";
import { checkMortgage, checkUnmortgage, mortgage, unmortgage } from "./rules/mortgage.js";
import { leaveOncePaid, payJailFine, useJailCard } from "./rules/jail.js";
import { checkOpenKick, checkVoteKick, openKick, openKickVote, settleKick, voteKick } from "./rules/kick.js";
import { roll } from "./rules/roll.js";
import { payChosenTax, pendingTax } from "./rules/tax.js";
import { endTurn } from "./rules/turn.js";
import { endIfOnlyBots } from "./rules/winning.js";
import { othersInTurnOrder } from "./selectors.js";
import type { ThemeWords } from "./themes/words.js";
import { formatMoney, wordsOf } from "./words.js";
import { SERVER_ID, type GameState, type Player, type PlayerId, type TurnStage } from "./types.js";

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

/** Every stage: answering a waiting offer needn't wait for the turn. */
const ANY_STAGE: readonly StageType[] = [
  "awaitingRoll",
  "awaitingBuyDecision",
  "awaitingTaxChoice",
  "auction",
  "awaitingEndTurn",
];


/** What a debtor can't do on their turn until they have paid: whatever plays on or spends. */
const WAITS_FOR_DEBT: ReadonlySet<GameActionType> = new Set([
  "roll",
  "buy",
  "decline",
  "payJailFine",
  "useJailCard",
  "endTurn",
  "payTaxFlat",
  "payTaxPercent",
  "build",
  "unmortgage",
]);

type PlayerActionType = Exclude<GameActionType, ServerActionType>;
type ActionRules = { [K in PlayerActionType]: ActionRule<Extract<GameAction, { type: K }>> };

/** An action the server sends online, as `SERVER_ID`: it acts for no player. */
interface ServerRule<A extends GameAction> {
  stages: readonly StageType[];
  check?: (state: GameState, action: A) => string | null;
  run: (draft: GameState, action: A) => GameEvent[];
}

type ServerActionTypes = ServerActionType | "closeAuction";
type ServerRules = { [K in ServerActionTypes]: ServerRule<Extract<GameAction, { type: K }>> };

/**
 * What the server may do online (SPEC.md Part 2, C2): take a player out of
 * the game, and end an auction when its countdown runs out. Nobody else can
 * remove a player; on one screen there is no server.
 */
const SERVER_RULES: ServerRules = {
  removePlayer: {
    stages: [
      "awaitingRoll",
      "awaitingBuyDecision",
      "awaitingTaxChoice",
      "auction",
      "awaitingEndTurn",
    ],
    check: (state, action) => (action.reason === "kicked" ? "A player is kicked by a vote of the others" : checkRemoval(state, action.playerId)),
    run: (draft, action) => removePlayer(draft, draft.players.find((p) => p.id === action.playerId)!, action.reason),
  },
  closeAuction: {
    stages: ["auction"],
    check: (state) => (pendingAuction(state) ? null : "There is no auction to close"),
    run: (draft) => closeAuction(draft),
  },
  openKick: {
    stages: ["awaitingRoll", "awaitingBuyDecision", "awaitingTaxChoice", "awaitingEndTurn"],
    check: (state, action) => checkOpenKick(state, action.playerId),
    run: (draft, action) => openKick(draft, action.playerId),
  },
};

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
    check: (state, player) => {
      if (!player.inJail) return `You are not in ${wordsOf(state).jail.place}`;
      if (player.cash < JAIL_FINE) return `You need ${formatMoney(JAIL_FINE, state)} to pay the ${wordsOf(state).fine}`;
      return null;
    },
    run: (draft, player) => payJailFine(draft, player),
  },
  useJailCard: {
    stages: ["awaitingRoll"],
    check: (state, player) => {
      if (!player.inJail) return `You are not in ${wordsOf(state).jail.place}`;
      if (player.jailCards.length === 0) return `You have no ${wordsOf(state).jailCard.full.one}`;
      return null;
    },
    run: (draft, player) => useJailCard(draft, player),
  },
  endTurn: {
    stages: ["awaitingEndTurn"],
    run: (draft) => endTurn(draft),
  },
  declareBankruptcy: {
    // Not during an auction, which has to finish first.
    stages: ANY_STAGE.filter((stage) => stage !== "auction"),
    check: (state, player) => checkBankruptcy(state, player),
    run: (draft, player) => declareBankruptcy(draft, player),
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
  voteKick: {
    stages: ["awaitingRoll", "awaitingBuyDecision", "awaitingTaxChoice", "awaitingEndTurn"],
    anyPlayer: true,
    check: (state, player) => checkVoteKick(state, player),
    run: (draft, player) => voteKick(draft, player),
  },
  offerTrade: {
    stages: ["awaitingRoll", "awaitingEndTurn"],
    check: (state, player, action) => checkOffer(state, player.id, action.to, action.give, action.get),
    run: (draft, player, action) => offerTrade(draft, player, action.to, action.give, action.get),
  },
  acceptTrade: {
    // Not during an auction: the highest bidder mustn't trade away the money they bid.
    stages: ANY_STAGE.filter((stage) => stage !== "auction"),
    anyPlayer: true,
    check: (state, player, action) => checkAccept(state, player, action.offerId),
    run: (draft, _player, action) => acceptTrade(draft, action.offerId),
  },
  declineTrade: {
    stages: ANY_STAGE,
    anyPlayer: true,
    check: (state, player, action) => checkAnswer(state, player, action.offerId),
    run: (draft, _player, action) => declineTrade(draft, action.offerId),
  },
  cancelTrade: {
    stages: ANY_STAGE,
    anyPlayer: true,
    check: (state, player, action) => checkCancel(state, player, action.offerId),
    run: (draft, _player, action) => cancelTrade(draft, action.offerId),
  },
  counterTrade: {
    stages: ANY_STAGE,
    anyPlayer: true,
    check: (state, player, action) => checkCounter(state, player, action.offerId, action.give, action.get),
    run: (draft, _player, action) => counterTrade(draft, action.offerId, action.give, action.get),
  },
};

/** Follows "You can't". A function when it has a word of the theme in it. */
const ACTION_LABELS: Record<GameActionType, string | ((words: ThemeWords) => string)> = {
  roll: "roll the dice",
  buy: "buy",
  decline: "decline",
  payJailFine: (words) => `pay the ${words.jailFine}`,
  useJailCard: (words) => `use ${words.jailCard.a}`,
  endTurn: "end your turn",
  payTaxFlat: "pay the flat tax",
  payTaxPercent: "pay the tax as a percent",
  declareBankruptcy: "declare bankruptcy",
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
  removePlayer: "remove a player",
  openKick: "open a vote to kick a player",
  voteKick: "vote to kick the player",
};

function actionLabel(state: GameState, type: GameActionType): string {
  const label = ACTION_LABELS[type];
  return typeof label === "string" ? label : label(wordsOf(state));
}

const STAGE_LABELS: Record<StageType, string> = {
  awaitingRoll: "the dice to be rolled",
  awaitingBuyDecision: "a decision to buy or decline",
  awaitingTaxChoice: "a choice of how to pay the tax",
  auction: "the auction to finish",
  awaitingEndTurn: "the turn to end",
};

type Rejection = { ok: false; code: RejectionCode; reason: string };

const reject = (code: RejectionCode, reason: string): Rejection => ({ ok: false, code, reason });

/** Checks whether `playerId` may take `action` now. Returns the rejection, or null if allowed. */
function validate(state: GameState, playerId: PlayerId, action: GameAction): Rejection | null {
  if (state.status === "finished") return reject("gameOver", "The game is over");
  if (playerId === SERVER_ID) return validateServer(state, action);
  if (isServerActionType(action.type)) return reject("notAllowed", `Only the server can ${actionLabel(state, action.type)}`);

  const player = state.players.find((p) => p.id === playerId);
  if (!player) return reject("unknownPlayer", "You are not a player in this game");
  if (player.bankrupt) return reject("bankrupt", "You are bankrupt and out of the game");

  const rule = RULES[action.type as PlayerActionType] as ActionRule<GameAction>;
  const current = state.players[state.currentPlayerIndex];
  if (!rule.anyPlayer && current?.id !== playerId) {
    return reject("notYourTurn", `It's ${current?.name ?? "someone else"}'s turn`);
  }

  if (!rule.stages.includes(state.turn.stage.type)) {
    return reject(
      "wrongStage",
      `You can't ${actionLabel(state, action.type)} now: the game is waiting for ${STAGE_LABELS[state.turn.stage.type]}`,
    );
  }

  if (WAITS_FOR_DEBT.has(action.type) && mustPayFirst(state, playerId)) {
    const how = canRaiseMoney(state, player)
      ? `sell ${wordsOf(state).house.many}, mortgage a tile or trade before you play on`
      : "trade for the money or declare bankruptcy";
    return reject("notAllowed", `You owe ${formatMoney(amountOwed(state, playerId), state)}: ${how}`);
  }

  const problem = rule.check?.(state, player, action);
  if (problem) return reject("notAllowed", problem);
  return null;
}

/** Checks a move the server sends as `SERVER_ID`: only its own rules, and none of a player's. */
function validateServer(state: GameState, action: GameAction): Rejection | null {
  const rule = serverRule(action);
  if (!rule) return reject("notAllowed", `The server doesn't ${actionLabel(state, action.type)}`);
  if (!rule.stages.includes(state.turn.stage.type)) {
    return reject("wrongStage", `The server can't ${actionLabel(state, action.type)} now: the game is waiting for ${STAGE_LABELS[state.turn.stage.type]}`);
  }
  const problem = rule.check?.(state, action);
  return problem ? reject("notAllowed", problem) : null;
}

function serverRule(action: GameAction): ServerRule<GameAction> | undefined {
  return Object.hasOwn(SERVER_RULES, action.type) ? (SERVER_RULES[action.type as ServerActionTypes] as ServerRule<GameAction>) : undefined;
}

/**
 * A copy for the rules to change. Points of the history are never changed once
 * written, so the copy shares them (only the list is new): a long game's
 * history isn't copied again on every action.
 */
function copyOf(state: GameState): GameState {
  const { history, ...rest } = state;
  return { ...clonePlain(rest), history: [...history] };
}

/**
 * Apply one player's action. `action` may come from the network, so it is
 * checked even though its type says GameAction.
 */
export function applyAction(state: GameState, playerId: PlayerId, action: GameAction): ActionResult {
  if (!isGameAction(action)) return reject("invalidAction", "Unknown action");

  const rejection = validate(state, playerId, action);
  if (rejection) return rejection;

  const draft = copyOf(state);
  const ran =
    playerId === SERVER_ID
      ? serverRule(action)!.run(draft, action)
      : (RULES[action.type as PlayerActionType] as ActionRule<GameAction>).run(draft, draft.players.find((p) => p.id === playerId)!, action);
  // Whatever the action changed, a jail fine now paid lets its player out, and
  // no offer that became impossible is left waiting; and a game left to bots alone ends.
  // A move of the player being voted on closes the vote; a vote that every other player has joined kicks.
  const closed: GameEvent[] =
    playerId === state.players[state.currentPlayerIndex]?.id && openKickVote(state)
      ? [{ type: "kickClosed", playerId }]
      : [];
  if (closed.length > 0) draft.kick = null;
  const events = [...ran, ...closed, ...settleKick(draft), ...leaveOncePaid(draft), ...cancelImpossibleOffers(draft)];
  // If that left only computer players in the game, it ends here.
  events.push(...endIfOnlyBots(draft));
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
 * least one tile; `actionTiles` says which. An answer to a trade offer (such as
 * `acceptTrade`) is listed when it is allowed on at least one waiting offer;
 * `actionOffers` says which.
 */
export function availableActions(state: GameState, playerId: PlayerId): GameActionType[] {
  return (Object.keys(RULES) as PlayerActionType[]).filter((type) => {
    if (isTileActionType(type)) return actionTiles(state, playerId, type).length > 0;
    if (isOfferActionType(type)) return actionOffers(state, playerId, type).length > 0;
    return validate(state, playerId, probe(state, playerId, type)) === null;
  });
}

/**
 * An action of this type to test with `validate`: a bid is tried at the lowest
 * amount allowed; an offer is the smallest one that could be made to the next
 * player.
 */
function probe(state: GameState, playerId: PlayerId, type: Exclude<GameActionType, OfferActionType>): GameAction {
  if (type === "bid") return { type, amount: minimumBid(state) ?? 0 };
  if (type === "offerTrade") {
    const candidates = othersInTurnOrder(state, playerId).map((p) => ({
      type: "offerTrade" as const,
      to: p.id,
      ...probeOffer(state, playerId, p.id),
    }));
    const valid = candidates.find((c) => checkOffer(state, playerId, c.to, c.give, c.get) === null);
    return valid ?? candidates[0] ?? { type: "offerTrade", to: "", give: emptySide(), get: emptySide() };
  }
  return { type } as GameAction;
}

/** The waiting offers `playerId` could answer or withdraw with this action right now, oldest first. */
export function actionOffers(state: GameState, playerId: PlayerId, type: OfferActionType): number[] {
  return state.offers
    .filter((offer) => {
      // A counter is tried with the offer turned round, which holds whenever the offer does.
      const action: GameAction =
        type === "counterTrade"
          ? { type, offerId: offer.id, give: offer.get, get: offer.give }
          : { type, offerId: offer.id };
      return validate(state, playerId, action) === null;
    })
    .map((offer) => offer.id);
}

/** The tiles on which `playerId` could take a tile action (such as `build`) right now, in board order. */
export function actionTiles(state: GameState, playerId: PlayerId, type: TileActionType): number[] {
  return BOARD.filter((tile) => validate(state, playerId, { type, tileIndex: tile.index }) === null).map(
    (tile) => tile.index,
  );
}
