/**
 * Games played by bots (bots/brain.ts), for the tournament (`npm run
 * check:bots`) and the tests. Any seat can be a bot or one of the game
 * checker's "play to win" players (`randomAction` with `toWin`), so bots can
 * be measured against each other and against them.
 *
 * The runner is the table: it asks whoever the game waits for, applies the
 * move, and runs the auction countdown (when nobody wants to bid any more, it
 * closes the auction, as the screen does). Every action can be checked with
 * the game checker's own checks.
 */
import { isOfferActionType, isTradeActionType, type GameAction, type GameActionType, type GameEvent } from "../actions.js";
import { applyAction, availableActions } from "../applyAction.js";
import type { GameSettings } from "../config.js";
import { createGame } from "../createGame.js";
import { nextRandom, seedRng } from "../rng.js";
import type { GameState, PlayerId } from "../types.js";
import { BOARD, buildingSaleValue, mortgageValue, unmortgageCost, type OwnableTile, type PropertyTile } from "../board.js";
import { explainBotMove } from "../bots/brain.js";
import { newBotMemory, rememberEvents, type BotMemory } from "../bots/trading.js";
import { raisableMoney, rentAhead } from "../bots/value.js";
import { amountOwed, canRaiseMoney } from "../rules/debt.js";
import { taxChoices } from "../rules/tax.js";
import type { BotPersonality } from "../bots/personality.js";
import { checkState, checkStep, randomAction } from "./gameCheck.js";

export interface BotGamePlan {
  name: string;
  seed: string;
  players: number;
  /** The seats played by bots, by player id (p1, p2, …); the others are the checker's "play to win" players. */
  bots: Record<PlayerId, BotPersonality>;
  settings?: Partial<GameSettings>;
  /**
   * Mark the bot seats as bots in the game (`Player.bot`), as a room or a local
   * game does, so a game whose people have all gone out ends at once ("only
   * bots left"). Off in the tournament: its bots all play on to a winner.
   */
  flagBots?: boolean;
}

export interface BotGameOptions {
  /** Milliseconds, for timing decisions (the script passes `performance.now`); none means no timing. */
  clock?: () => number;
  /** Check every action with the game checker's `checkStep` and `checkState` (slower). */
  check?: boolean;
  /** Stop with a problem after this many actions. */
  maxActions?: number;
  /**
   * Whether the checker's players trade (offer, answer and counter, at random,
   * as in the game checker). Default true. Bots trade either way; with it off
   * the table is like for like (bots only trade with bots).
   */
  playersTrade?: boolean;
  /** Called after every action, for diagnostics; a bot's move comes with its reason (and its mistake, if it was one). */
  onStep?: (
    before: GameState,
    step: { playerId: PlayerId; action: GameAction; reason?: string; mistake?: string },
    after: GameState,
    events: GameEvent[],
  ) => void;
}

export interface BotGameResult {
  plan: BotGamePlan;
  state: GameState;
  winnerId: PlayerId | null;
  /** How the game ended: the last player left, the turn limit (the richest wins), or a problem. */
  endedBy: "lastPlayer" | "turnLimit" | "problem";
  turns: number;
  actions: number;
  /** Decisions bots made, and the slowest, in milliseconds (0 without a clock). */
  botDecisions: number;
  slowestMs: number;
  slowestWhat: string;
  /** Bot choices that fell back because the plan wasn't allowed: must be none. */
  fallbacks: string[];
  /** What the bots did, by kind of move (`buy`, `decline`, `bid`, …). */
  botMoves: Map<string, number>;
  /** By bot: its moves by kind (plus `rollInJail` for staying in jail), its mistakes and the choices where one could happen, and its offers (sent, and accepted by the other side). */
  byBot: Map<PlayerId, { moves: Map<string, number>; mistakes: number; chances: number; offersSent: number; offersAccepted: number }>;
  /** Offers by the checker's players that the rules refused (they make some on purpose): skipped. */
  refusedOffers: number;
  /** The first problem found (the game stops there). */
  problems: string[];
}

const DEFAULT_MAX_ACTIONS = 200_000;
/** How often, when offers wait between other players, one of them is answered first. */
const ANSWER_CHANCE = 0.3;

export function startBotGame(plan: BotGamePlan): GameState {
  const players = Array.from({ length: plan.players }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
    color: `#${(i + 1).toString(16).repeat(6)}`,
    ...(plan.flagBots && Object.hasOwn(plan.bots, `p${i + 1}`) ? { bot: true as const } : {}),
  }));
  return createGame({ players, settings: plan.settings, seed: plan.seed });
}

/**
 * `count` whole games for `check:full`: 3 to 6 seats, the first one or two
 * played by the checker's "play to win" players (the people), the rest by bots
 * of every style and skill, marked as bots. A game ends with a winner, or when
 * the people have all gone out ("only bots left"). The rules rotate: standard,
 * house rules, no auctions.
 */
export function fullBotGamePlans(seed: string, count: number): BotGamePlan[] {
  const rules: { name: string; settings?: Partial<GameSettings> }[] = [
    { name: "standard" },
    { name: "house rules", settings: { holidayPot: true, collectRentInJail: false, doubleRentOnFullSet: false } },
    { name: "no auctions", settings: { auctions: false } },
  ];
  const styles = ["careful", "steady", "bold", "trader"] as const;
  return Array.from({ length: count }, (_, i) => {
    const players = 3 + (i % 4);
    const people = i % 3 === 0 ? 2 : 1;
    const bots: Record<PlayerId, BotPersonality> = {};
    for (let seat = people; seat < players; seat++) bots[`p${seat + 1}`] = { style: styles[(i + seat) % styles.length]!, skill: 0.6 + (0.4 * ((i * 7 + seat * 3) % 10)) / 10 };
    const rule = rules[i % rules.length]!;
    const name = `bot game ${i + 1} · ${players} seats, ${people} ${people === 1 ? "person" : "people"} · ${rule.name}`;
    return { name, seed: `${seed}/${name}`, players, bots, settings: rule.settings, flagBots: true };
  });
}

export function playBotGame(plan: BotGamePlan, options: BotGameOptions = {}): BotGameResult {
  let state = startBotGame(plan);
  const choices = { rng: seedRng(`${plan.seed}/table`) };
  const tableRandom = () => nextRandom(choices);
  // Each bot has its own random, as in a browser: its choices don't depend on the others'.
  const botRandoms = new Map(Object.keys(plan.bots).map((id) => {
    const holder = { rng: seedRng(`${plan.seed}/bot/${id}`) };
    return [id, () => nextRandom(holder)] as const;
  }));
  const memories = new Map<PlayerId, BotMemory>(Object.keys(plan.bots).map((id) => [id, newBotMemory()]));
  const result: BotGameResult = {
    plan,
    state,
    winnerId: null,
    endedBy: "problem",
    turns: 0,
    actions: 0,
    botDecisions: 0,
    slowestMs: 0,
    slowestWhat: "",
    fallbacks: [],
    botMoves: new Map(),
    byBot: new Map(Object.keys(plan.bots).map((id) => [id, { moves: new Map(), mistakes: 0, chances: 0, offersSent: 0, offersAccepted: 0 }])),
    refusedOffers: 0,
    problems: [],
  };
  const maxActions = options.maxActions ?? DEFAULT_MAX_ACTIONS;
  let refusedInARow = 0;
  const isBot = (id: PlayerId) => Object.hasOwn(plan.bots, id);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(tableRandom() * items.length)]!;

  /** A bot's move now, timed. */
  const askBot = (id: PlayerId): GameAction | null => {
    const started = options.clock?.() ?? 0;
    const choice = explainBotMove(state, id, plan.bots[id]!, botRandoms.get(id)!, memories.get(id));
    const ms = (options.clock?.() ?? 0) - started;
    result.botDecisions++;
    if (ms > result.slowestMs) {
      result.slowestMs = ms;
      result.slowestWhat = `${id} at turn ${state.turn.number} (${state.turn.stage.type}): ${choice.reason}`;
    }
    if (choice.reason.startsWith("fallback")) result.fallbacks.push(`${id} at turn ${state.turn.number}: ${choice.reason}`);
    // Mistakes and chances count for moves that are made: a bid it doesn't get to place doesn't count.
    lastChoice.set(id, choice);
    return choice.action;
  };
  const playersTrade = options.playersTrade ?? true;
  const lastChoice = new Map<PlayerId, ReturnType<typeof explainBotMove>>();
  const askPlayer = (id: PlayerId, wanted: (type: GameActionType) => boolean) =>
    randomAction(state, id, tableRandom, (type) => wanted(type) && (playersTrade || !isTradeActionType(type)), true);

  const startProblems = checkState(state);
  if (startProblems.length > 0) result.problems.push(`The starting state is wrong: ${startProblems.join("; ")}`);

  while (state.status === "playing" && result.problems.length === 0) {
    if (result.actions >= maxActions) {
      result.problems.push(`No winner after ${maxActions} actions (turn ${state.turn.number})`);
      break;
    }
    const step = nextStep();
    if (!step) {
      const current = state.players[state.currentPlayerIndex]!;
      result.problems.push(`Stuck at turn ${state.turn.number}: ${current.id}${isBot(current.id) ? " (a bot)" : ""} has no move while the game waits for ${state.turn.stage.type}`);
      break;
    }
    const before = state;
    const outcome = applyAction(state, step.playerId, step.action);
    result.actions++;
    if (!outcome.ok && !isBot(step.playerId) && !step.byClock && (step.action.type === "offerTrade" || step.action.type === "counterTrade")) {
      // The checker's players now and then make an offer the rules don't allow, on purpose: it is skipped, as in the game checker.
      result.refusedOffers++;
      if (++refusedInARow > 200) {
        result.problems.push(`Turn ${state.turn.number}: every trade offer tried was refused`);
        break;
      }
      continue;
    }
    refusedInARow = 0;
    if (!outcome.ok) {
      const who = isBot(step.playerId) || step.byClock ? (step.byClock ? "the clock" : `bot ${step.playerId}`) : `player ${step.playerId}`;
      result.problems.push(`Turn ${state.turn.number}: ${who}'s ${JSON.stringify(step.action)} was refused (${outcome.code}): ${outcome.reason}`);
      break;
    }
    if (isBot(step.playerId) && !step.byClock) {
      result.botMoves.set(step.action.type, (result.botMoves.get(step.action.type) ?? 0) + 1);
      const mine = result.byBot.get(step.playerId)!;
      const kind = step.action.type === "roll" && before.players.find((p) => p.id === step.playerId)!.inJail ? "rollInJail" : step.action.type;
      mine.moves.set(kind, (mine.moves.get(kind) ?? 0) + 1);
      const choice = lastChoice.get(step.playerId);
      if (choice) {
        mine.chances += choice.chances ?? 0;
        if (choice.mistake) mine.mistakes++;
      }
      const broken = botPromiseBroken(state, step.playerId, step.action);
      if (broken) result.problems.push(`Turn ${state.turn.number}: bot ${step.playerId} (${plan.bots[step.playerId]!.style}) ${broken}`);
    }
    const said = isBot(step.playerId) && !step.byClock ? lastChoice.get(step.playerId) : undefined;
    options.onStep?.(before, { ...step, reason: said?.reason, mistake: said?.mistake }, outcome.state, outcome.events);
    state = outcome.state;
    for (const [id, memory] of memories) rememberEvents(memory, id, outcome.events, before.turn.number);
    if (options.check) {
      const problems = [...checkStep(before, { playerId: step.playerId, action: step.action }, state, outcome.events), ...checkState(state)];
      if (problems.length > 0) result.problems.push(...problems.map((p) => `Turn ${before.turn.number}, ${step.playerId} ${step.action.type}: ${p}`));
    }
    if (outcome.events.some((e) => e.type === "turnLimitReached")) result.endedBy = "turnLimit";
    else if (state.status === "finished") result.endedBy = "lastPlayer";
  }

  for (const [id, memory] of memories) {
    const mine = result.byBot.get(id)!;
    mine.offersSent = memory.sent;
    mine.offersAccepted = memory.accepted;
  }
  result.state = state;
  result.turns = state.turn.number;
  result.winnerId = state.winnerId;
  if (result.problems.length > 0) result.endedBy = "problem";
  return result;

  /** Who acts next, with what: an answer to an offer now and then, else whoever the turn or the auction waits for. */
  function nextStep(): { playerId: PlayerId; action: GameAction; byClock?: boolean } | null {
    // Offers to a bot are answered at once (it turns them down); offers between others now and then.
    for (const offer of state.offers) {
      if (isBot(offer.to)) {
        const action = askBot(offer.to);
        if (action) return { playerId: offer.to, action };
      }
    }
    if (state.offers.length > 0 && tableRandom() < ANSWER_CHANCE) {
      const offer = pick(state.offers);
      const id = tableRandom() < 0.85 ? offer.to : offer.from;
      if (!isBot(id)) {
        const action = askPlayer(id, isOfferActionType);
        if (action) return { playerId: id, action };
      }
    }

    const stage = state.turn.stage;
    if (stage.type === "auction") {
      // Everyone still in may bid; whoever wants to is quicker or slower at random.
      const bidders: { playerId: PlayerId; action: GameAction }[] = [];
      for (const player of state.players) {
        if (player.bankrupt) continue;
        if (isBot(player.id)) {
          const action = askBot(player.id);
          if (action?.type === "bid") bidders.push({ playerId: player.id, action });
        } else {
          // A "play to win" player bids or lets the countdown run out (`closeAuction`), as in the game checker.
          const action = askPlayer(player.id, (t) => t === "bid" || t === "closeAuction");
          if (action) bidders.push({ playerId: player.id, action });
        }
      }
      if (bidders.length > 0) return pick(bidders);
      // Nobody bids any more: the countdown runs out.
      return { playerId: state.players[state.currentPlayerIndex]!.id, action: { type: "closeAuction" }, byClock: true };
    }

    const current = state.players[state.currentPlayerIndex]!;
    if (isBot(current.id)) {
      const action = askBot(current.id);
      return action ? { playerId: current.id, action } : null;
    }
    const onTurn = (type: GameActionType) => !isOfferActionType(type) && type !== "closeAuction" && type !== "voteKick";
    const action = askPlayer(current.id, onTurn);
    if (action) return { playerId: current.id, action };
    // A "play to win" player with nothing but trades left: anything allowed but answers.
    const any: GameActionType[] = availableActions(state, current.id).filter((t) => !isTradeActionType(t));
    return any.length > 0 ? { playerId: current.id, action: randomAction(state, current.id, tableRandom, (t) => any.includes(t), true)! } : null;
  }
}

/**
 * Whether a bot's move breaks one of the brain's promises (bots/brain.ts),
 * whatever its personality and its mistakes: the broken promise, or null.
 * `state` is the game just before the move.
 */
export function botPromiseBroken(state: GameState, botId: PlayerId, action: GameAction): string | null {
  const me = state.players.find((p) => p.id === botId)!;
  if (action.type === "declareBankruptcy") {
    if (amountOwed(state, botId) === 0) return "declared bankruptcy owing nothing";
    if (canRaiseMoney(state, me)) return `declared bankruptcy owing $${amountOwed(state, botId)} while it could still sell or mortgage`;
  }
  if (action.type === "payTaxFlat" || action.type === "payTaxPercent") {
    const choices = taxChoices(state, me);
    if (choices) {
      const paid = action.type === "payTaxFlat" ? choices.flat : choices.percent;
      const least = Math.min(choices.flat, choices.percent);
      if (paid > least) return `paid $${paid} Income Tax when $${least} was a choice`;
    }
  }
  // Spending: it must still be able to pay the worst rent it could land on next.
  let spend = 0;
  let gains = 0;
  if (action.type === "buy" && state.turn.stage.type === "awaitingBuyDecision") {
    const tile = BOARD[state.turn.stage.tileIndex] as OwnableTile;
    spend = tile.price;
    gains = mortgageValue(tile);
  } else if (action.type === "bid" && state.turn.stage.type === "auction") {
    const tile = BOARD[state.turn.stage.tileIndex] as OwnableTile;
    spend = action.amount;
    gains = mortgageValue(tile);
  } else if (action.type === "build") {
    const tile = BOARD[action.tileIndex] as PropertyTile;
    spend = tile.houseCost;
    gains = buildingSaleValue(tile);
  } else if (action.type === "unmortgage") {
    const tile = BOARD[action.tileIndex] as OwnableTile;
    spend = unmortgageCost(tile);
    gains = mortgageValue(tile);
  }
  if (spend > 0) {
    const worst = rentAhead(state, botId).worst;
    const could = me.cash - spend + raisableMoney(state, botId) + gains;
    if (could < worst) return `spent $${spend} (${action.type}) leaving $${could} it could find, less than the $${worst} rent it could land on next`;
  }
  return null;
}
