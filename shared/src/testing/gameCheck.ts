/**
 * The game checker: plays whole random games through the real engine and
 * checks every action. Used by `npm run check:games` (scripts/check-games.ts)
 * and by `simulation.test.ts`. Not exported from the package.
 *
 * After every action it checks money, the state's own rules, what each event
 * claims, and that the next player has something to do. Over all the games it
 * checks every feature happened at least once: the feature lists below are
 * keyed by the engine's own types, so a new event or payment reason doesn't
 * compile until it is listed here, and then fails the check until random
 * games actually produce it.
 */
import {
  isTileActionType,
  type GameAction,
  type GameEvent,
  type JailReason,
  type LeftJailHow,
  type PaymentReason,
  type RentWaivedReason,
  TILE_ACTION_TYPES,
} from "../actions.js";
import { actionRejection, actionTiles, applyAction, availableActions } from "../applyAction.js";
import {
  BOARD,
  BOARD_SIZE,
  HOTEL,
  JAIL_INDEX,
  groupTiles,
  isOwnable,
  type ColorGroup,
} from "../board.js";
import { CARDS, CARD_DECKS, JAIL_CARD_ID, type CardDeck } from "../cards.js";
import type { GameSettings } from "../config.js";
import { createGame } from "../createGame.js";
import { nextRandom, seedRng } from "../rng.js";
import { minimumBid } from "../rules/auction.js";
import { rentQuote } from "../rules/rent.js";
import { MAX_DOUBLES } from "../rules/roll.js";
import type { GameState, PlayerId, TradeSide } from "../types.js";

// ---------------------------------------------------------------------------
// Features: everything the engine can do, as seen in its events.
// ---------------------------------------------------------------------------

const EVENTS: Record<GameEvent["type"], string> = {
  turnStarted: "the turn passes to the next player",
  diceRolled: "dice are rolled",
  moved: "a piece moves",
  payment: "money changes hands",
  bought: "a tile is bought",
  declined: "a tile is declined",
  auctionStarted: "a declined tile goes up for auction",
  bidPlaced: "a bid is placed",
  auctionWon: "an auction is won",
  auctionUnsold: "an auction ends with no bids",
  tradeOffered: "a trade is offered",
  tradeCountered: "a trade offer is answered with a counter-offer",
  tradeAccepted: "a trade is accepted",
  tradeDeclined: "a trade is declined",
  tradeCancelled: "a trade offer is cancelled",
  built: "a house is built",
  soldBuilding: "a house is sold back",
  mortgaged: "a tile is mortgaged",
  unmortgaged: "a mortgage is paid off",
  rentWaived: "rent is waived",
  drewCard: "a card is drawn",
  wentToJail: "a player goes to jail",
  stayedInJail: "a player fails to roll doubles in jail",
  leftJail: "a player leaves jail",
  wentOnHoliday: "a player lands on Holiday",
  turnSkipped: "a turn is skipped for a holiday",
};

const PAYMENTS: Record<PaymentReason, string> = {
  passedStart: "collecting for passing Start",
  landedOnStart: "collecting more for landing exactly on Start",
  purchase: "paying for a tile",
  rent: "paying rent",
  tax: "paying tax",
  jailFine: "paying the jail fine",
  card: "paying or collecting for a card",
  holidayPot: "collecting the Holiday pot",
  building: "paying for a house or hotel",
  buildingSale: "selling a house or hotel back",
  mortgage: "getting cash for a mortgage",
  unmortgage: "paying off a mortgage",
  auction: "paying for a tile won at auction",
  trade: "handing over cash in a trade",
};

const JAIL_REASONS: Record<JailReason, string> = {
  threeDoubles: "jail for three doubles",
  goToJailTile: "jail from the Go to Jail tile",
  card: "jail from a card",
};

const LEFT_JAIL: Record<LeftJailHow, string> = {
  rolledDoubles: "out of jail by rolling doubles",
  paidFine: "out of jail by paying the fine",
  usedCard: "out of jail with a card",
  thirdFailedRoll: "out of jail after a third failed roll",
};

const RENT_WAIVED: Record<RentWaivedReason, string> = {
  mortgaged: "no rent on a mortgaged tile",
  ownerInJail: "no rent while the owner is in jail",
};

const DECKS: Record<CardDeck, string> = {
  chance: "drawing a Surprise card",
  chest: "drawing a Treasure card",
};

/** Every feature the games must show, with what it means. */
export const FEATURES: ReadonlyMap<string, string> = new Map([
  ...Object.entries(EVENTS),
  ...Object.entries(PAYMENTS).map(([k, v]) => [`payment:${k}`, v] as const),
  ...Object.entries(JAIL_REASONS).map(([k, v]) => [`wentToJail:${k}`, v] as const),
  ...Object.entries(LEFT_JAIL).map(([k, v]) => [`leftJail:${k}`, v] as const),
  ...Object.entries(RENT_WAIVED).map(([k, v]) => [`rentWaived:${k}`, v] as const),
  ...Object.entries(DECKS).map(([k, v]) => [`drewCard:${k}`, v] as const),
  ["built:hotel", "a hotel is built"],
  ["soldBuilding:hotel", "a hotel is sold back to 4 houses"],
  ["mortgaged:station", "a station or utility is mortgaged"],
  ["rent:withHouses", "rent with houses or a hotel"],
  ["card:repairs", "a repairs card charging for buildings"],
  ["tax:flat", "choosing the flat Income Tax"],
  ["tax:percent", "choosing the percent Income Tax"],
  ["wentOnHoliday:doubles", "landing on Holiday with doubles (no turn missed)"],
  ["declined:noAuction", "declining a tile with auctions off (it stays with the bank)"],
  ["bidPlaced:outbid", "a bid that beats an earlier bid"],
  ["bidPlaced:byDecliner", "the player who declined bidding at the auction"],
  ["auctionWon:byOther", "someone else winning the auction"],
  ["tradeAccepted:tiles", "a trade that moves tiles"],
  ["tradeAccepted:cash", "a trade that moves cash"],
  ["tradeAccepted:jailCard", "a trade that moves a jail card"],
  ["tradeAccepted:bothWays", "a trade where both sides give something"],
  ["tradeAccepted:mortgaged", "a trade that moves a mortgaged tile"],
  ["tradeAccepted:completesSet", "a trade that gives someone a whole colour set"],
  ["trade:refused", "an offer that breaks the trade rules being refused"],
]);

/**
 * Features no action can reach yet, with the roadmap step that makes them
 * possible. They are reported but don't fail the check. Remove the entry in
 * that step: from then on the games must show the feature.
 */
export const NOT_YET_POSSIBLE: ReadonlyMap<string, string> = new Map<string, string>([]);

/** The feature keys one event shows. */
function featuresOf(event: GameEvent): string[] {
  const keys: string[] = [event.type];
  switch (event.type) {
    case "payment":
      keys.push(`payment:${event.reason}`);
      break;
    case "wentToJail":
      keys.push(`wentToJail:${event.reason}`);
      break;
    case "leftJail":
      keys.push(`leftJail:${event.how}`);
      break;
    case "rentWaived":
      keys.push(`rentWaived:${event.reason}`);
      break;
    case "drewCard":
      keys.push(`drewCard:${event.deck}`);
      break;
    case "built":
      if (event.buildings === HOTEL) keys.push("built:hotel");
      break;
    case "soldBuilding":
      if (event.buildings === HOTEL - 1) keys.push("soldBuilding:hotel");
      break;
    case "mortgaged":
      if (BOARD[event.tileIndex]?.type !== "property") keys.push("mortgaged:station");
      break;
    case "wentOnHoliday":
      if (!event.missesNextTurn) keys.push("wentOnHoliday:doubles");
      break;
  }
  return keys;
}

// ---------------------------------------------------------------------------
// Amounts, written out here from ROADMAP.md "Rule decisions" rather than taken
// from the engine, so a wrong formula in the engine can't agree with itself.
// ---------------------------------------------------------------------------

/** Mortgage: get 50% of the price. */
const expectedMortgage = (price: number) => Math.floor(price / 2);
/** Unmortgage: pay back 55% of the price, rounded up. */
const expectedUnmortgage = (price: number) => Math.ceil((price * 55) / 100);
/** Selling a building: half the house cost. */
const expectedSale = (houseCost: number) => Math.floor(houseCost / 2);
/** Start: $200 for passing it, $300 for landing exactly on it. */
const PASS_START = 200;
const LAND_ON_START = 300;
/**
 * Income Tax: $200, or 10% (rounded down) of the money received since the end
 * of the player's last turn (not mortgage loans), the player's choice. Luxury Tax: $100.
 */
const INCOME_TAX = { flat: 200, percent: (income: number) => Math.max(0, Math.floor(income / 10)) };
const NOT_INCOME: ReadonlySet<PaymentReason> = new Set(["mortgage", "trade"]);
const LUXURY_TAX = 100;
const HOLIDAY_INDEX = BOARD.findIndex((tile) => tile.type === "holiday");

/** Auctions: the first bid is at least $2, each next bid at least $2 more. */
const AUCTION = { minBid: 2, minRaise: 2 };

/** How often a player who could offer a trade actually does (otherwise trades would swamp the games). */
const TRADE_CHANCE = 0.06;

const isEmptySide = (side: TradeSide) => side.cash === 0 && side.tiles.length === 0 && side.jailCards === 0;

/** Whether any tile of this tile's colour set has a house or a hotel. */
function setHasBuildings(state: GameState, tileIndex: number): boolean {
  const tile = BOARD[tileIndex];
  return tile?.type === "property" && groupTiles(tile.group).some((i) => (state.properties[i]?.buildings ?? 0) > 0);
}

/**
 * Everything wrong with `fromId` offering `give` for `get` to `toId`, by the
 * trade rules written out here: both are in the game and different; something
 * changes hands; each side gives only cash, jail cards and tiles it holds; tiles
 * are properties, stations or utilities with no buildings in their colour set
 * (mortgaged ones are fine).
 */
function tradeProblems(state: GameState, fromId: PlayerId, toId: PlayerId, give: TradeSide, get: TradeSide): string[] {
  const from = state.players.find((p) => p.id === fromId);
  const to = state.players.find((p) => p.id === toId);
  const problems: string[] = [];
  if (!from || from.bankrupt || !to || to.bankrupt) return ["someone isn't in the game"];
  if (from.id === to.id) problems.push("trading with yourself");
  if (isEmptySide(give) && isEmptySide(get)) problems.push("nothing is traded");
  for (const [giver, side] of [
    [from, give],
    [to, get],
  ] as const) {
    if (side.cash < 0 || side.jailCards < 0) problems.push(`${giver.id} gives a negative amount`);
    if (side.cash > giver.cash) problems.push(`${giver.id} gives $${side.cash} with $${giver.cash}`);
    if (side.jailCards > giver.jailCards.length) problems.push(`${giver.id} gives ${side.jailCards} jail cards with ${giver.jailCards.length}`);
    if (new Set(side.tiles).size !== side.tiles.length) problems.push(`${giver.id} gives a tile twice`);
    for (const index of side.tiles) {
      const tile = BOARD[index];
      if (!tile || !isOwnable(tile)) problems.push(`${giver.id} gives ${tile?.name}, which can't be owned`);
      else if (state.properties[index]?.owner !== giver.id) problems.push(`${giver.id} gives ${tile.name}, which they don't own`);
      else if (setHasBuildings(state, index)) problems.push(`${giver.id} gives ${tile.name}, in a set with buildings`);
    }
  }
  return problems;
}

/** What is wrong with the offer or counter-offer a step makes, by `tradeProblems`. */
function ownTradeProblems(state: GameState, step: Step): string[] {
  const { action, playerId } = step;
  const stage = state.turn.stage;
  if (action.type === "offerTrade") return tradeProblems(state, playerId, action.to, action.give, action.get);
  if (action.type === "counterTrade" && stage.type === "trade") {
    return tradeProblems(state, playerId, stage.offer.from, action.give, action.get);
  }
  return [];
}

/** Actions where a player chooses to spend: each needs the cash, so it never leaves them below $0. */
const SPENDING: ReadonlySet<string> = new Set(["buy", "build", "unmortgage", "payJailFine"]);

// ---------------------------------------------------------------------------
// Games to play.
// ---------------------------------------------------------------------------

export interface GamePlan {
  /** Shown in the report, e.g. "4 players · house rules". */
  name: string;
  seed: string;
  players: number;
  turns: number;
  settings?: Partial<GameSettings>;
  /** Colour sets given out at the start (player n gets the nth), so building happens. */
  sets?: ColorGroup[];
}

const HOUSE_RULES: Partial<GameSettings> = { holidayPot: true, collectRentInJail: false, doubleRentOnFullSet: false };

/**
 * The standard games: every player count, both rule sets, and games that
 * start with colour sets (random play rarely completes one before trading).
 * `seed` changes every game's dice and choices.
 */
export function standardPlans(seed: string, turns = 400): GamePlan[] {
  const plans: GamePlan[] = [];
  for (const players of [2, 3, 4, 5, 6]) plans.push({ name: `${players} players`, seed, players, turns });
  plans.push({ name: "4 players · house rules", seed, players: 4, turns, settings: HOUSE_RULES });
  plans.push({ name: "3 players · no auctions", seed, players: 3, turns, settings: { auctions: false } });
  plans.push({ name: "3 players · colour sets", seed, players: 3, turns, sets: ["brown", "lightBlue", "pink"] });
  plans.push({
    name: "4 players · colour sets",
    seed,
    players: 4,
    turns,
    sets: ["orange", "red", "yellow", "green"],
  });
  plans.push({
    name: "5 players · colour sets · house rules",
    seed,
    players: 5,
    turns,
    settings: HOUSE_RULES,
    sets: ["brown", "lightBlue", "pink", "orange", "darkBlue"],
  });
  return plans.map((plan) => ({ ...plan, seed: `${seed}/${plan.name}` }));
}

/** The plan's game before its first action. */
export function startGame(plan: GamePlan): GameState {
  const players = Array.from({ length: plan.players }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
    color: `#${(i + 1).toString(16).repeat(6)}`,
  }));
  const state = createGame({ players, settings: plan.settings, seed: plan.seed });
  plan.sets?.forEach((group, i) => {
    const owner = state.players[i]?.id ?? null;
    for (const index of groupTiles(group)) state.properties[index] = { owner, buildings: 0, mortgaged: false };
  });
  return state;
}

/** Some of what a player holds, to put into a trade: tiles they can trade, cash, a jail card. */
function randomSide(state: GameState, playerId: PlayerId, random: () => number): TradeSide {
  const player = state.players.find((p) => p.id === playerId);
  const tiles: number[] = [];
  for (const tile of BOARD) {
    // Now and then a tile in a built-on set is offered too: the engine must refuse it.
    const mine =
      isOwnable(tile) &&
      state.properties[tile.index]?.owner === playerId &&
      (!setHasBuildings(state, tile.index) || random() < 0.1);
    if (mine && tiles.length < 3 && random() < 0.25) tiles.push(tile.index);
  }
  const cash = player && player.cash > 0 && random() < 0.6 ? Math.floor(random() * Math.min(player.cash, 500)) : 0;
  const jailCards = player && player.jailCards.length > 0 && random() < 0.7 ? 1 : 0;
  return { cash, tiles, jailCards };
}

/**
 * An offer between two players: mostly one that is allowed, sometimes one that
 * breaks a rule (too much cash, a tile the giver doesn't own), so refusals are
 * checked too.
 */
function randomOffer(state: GameState, fromId: PlayerId, toId: PlayerId, random: () => number): { give: TradeSide; get: TradeSide } {
  let give = randomSide(state, fromId, random);
  let get = randomSide(state, toId, random);
  // An empty offer is mostly padded out, but now and then sent as it is: the engine must refuse it.
  if (isEmptySide(give) && isEmptySide(get) && random() < 0.7) {
    give = { ...give, cash: Math.min(1, state.players.find((p) => p.id === fromId)?.cash ?? 0) };
  }
  const roll = random();
  if (roll < 0.08) {
    give = { ...give, cash: give.cash + 5000 }; // more than anyone has
  } else if (roll < 0.16) {
    get = { ...get, tiles: [...get.tiles, Math.floor(random() * BOARD_SIZE)] }; // maybe not theirs, maybe not even a property
  }
  return { give, get };
}

/**
 * An allowed action for `playerId`, chosen with `random` (0 ≤ r < 1): first a
 * type from `availableActions`, then, for a tile action, one of its tiles.
 * Null when nothing is allowed.
 */
export function randomAction(state: GameState, playerId: PlayerId, random: () => number): GameAction | null {
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  let types = availableActions(state, playerId);
  if (types.length === 0) return null;
  // Offers and counter-offers are rarer than other choices, or trades would swamp the games.
  if (types.length > 1 && types.includes("offerTrade") && random() >= TRADE_CHANCE) types = types.filter((t) => t !== "offerTrade");
  if (types.length > 1 && types.includes("counterTrade") && random() >= 0.3) types = types.filter((t) => t !== "counterTrade");
  const type = pick(types);
  if (type === "offerTrade") {
    const partners = state.players.filter((p) => p.id !== playerId && !p.bankrupt);
    // Now and then the offer is to oneself: the engine must refuse it.
    const to = random() < 0.03 ? state.players.find((p) => p.id === playerId)! : pick(partners);
    return { type, to: to.id, ...randomOffer(state, playerId, to.id, random) };
  }
  if (type === "counterTrade") {
    const stage = state.turn.stage;
    return { type, ...randomOffer(state, playerId, stage.type === "trade" ? stage.offer.from : "", random) };
  }
  if (type === "bid") {
    // Any amount from the least allowed up to the player's cash (at most $120 above the least).
    const least = minimumBid(state)!;
    const most = Math.min(state.players.find((p) => p.id === playerId)!.cash, least + 120);
    return { type, amount: least + Math.floor(random() * (most - least + 1)) };
  }
  return isTileActionType(type) ? { type, tileIndex: pick(actionTiles(state, playerId, type)) } : ({ type } as GameAction);
}

/**
 * Who acts next, with what: the current player, except in an auction, where
 * any player still in the game may bid or close it, and while a trade offer is
 * open, when its two players answer or cancel. Null when nobody can act.
 */
export function randomStep(state: GameState, random: () => number): Step | null {
  const current = state.players[state.currentPlayerIndex]!;
  const stage = state.turn.stage;
  const candidates =
    stage.type === "auction"
      ? state.players.filter((p) => !p.bankrupt)
      : stage.type === "trade"
        ? state.players.filter((p) => p.id === stage.offer.to || p.id === stage.offer.from)
        : [current];
  const actors = candidates.filter((p) => availableActions(state, p.id).length > 0);
  if (actors.length === 0) return null;
  // In a trade the player answering acts far more often than the one who made the offer (who could only cancel).
  const answering = stage.type === "trade" ? actors.find((p) => p.id === stage.offer.to) : undefined;
  const actor = answering && random() < 0.85 ? answering : actors[Math.floor(random() * actors.length)]!;
  const action = randomAction(state, actor.id, random);
  return action && { playerId: actor.id, action };
}

// ---------------------------------------------------------------------------
// Playing and checking.
// ---------------------------------------------------------------------------

export interface Step {
  playerId: PlayerId;
  action: GameAction;
}

export interface Problem {
  /** 1 for the first action of the game. */
  actionNumber: number;
  turn: number;
  step: Step | null;
  message: string;
}

export interface GameRun {
  plan: GamePlan;
  state: GameState;
  /** Every action taken, in order: replaying them from `startGame(plan)` gives `state`. */
  steps: Step[];
  /** Feature keys seen, with how often. */
  seen: Map<string, number>;
  /** The first problem found (the game stops there), or none. */
  problems: Problem[];
}

/** Extra checks for each action (the screen's playback, for example). Returns problems found. */
export type ExtraCheck = (before: GameState, step: Step, after: GameState, events: GameEvent[]) => string[];

/** Play `plan` with random choices, checking every action. Stops at the first problem. */
export function playGame(plan: GamePlan, extraCheck?: ExtraCheck): GameRun {
  let state = startGame(plan);
  const choices = { rng: seedRng(`${plan.seed}/choices`) };
  // The checker's own count of each player's income this round, from the payments.
  const income = new Map(state.players.map((p) => [p.id, 0]));
  const run: GameRun = { plan, state, steps: [], seen: new Map(), problems: [] };
  let refusedInARow = 0;
  const fail = (step: Step | null, message: string) =>
    run.problems.push({ actionNumber: run.steps.length, turn: state.turn.number, step, message });

  const startProblems = checkState(state);
  if (startProblems.length > 0) {
    fail(null, `The starting state is wrong: ${startProblems.join("; ")}`);
    return run;
  }

  while (state.turn.number <= plan.turns) {
    const step = randomStep(state, () => nextRandom(choices));
    if (!step) {
      const current = state.players[state.currentPlayerIndex]!.id;
      fail(null, `${current} has nothing to do while the game waits for ${state.turn.stage.type}`);
      break;
    }
    const { playerId, action } = step;
    // An offer is checked against the trade rules written out here: the engine must agree.
    if (action.type === "offerTrade" || action.type === "counterTrade") {
      const mine = ownTradeProblems(state, step);
      const engine = actionRejection(state, playerId, action);
      if ((mine.length === 0) !== (engine === null)) {
        run.steps.push(step);
        const verdict = mine.length === 0 ? "allowed" : `not allowed (${mine.join("; ")})`;
        fail(step, `The engine ${engine ? `refuses (${engine.reason})` : "allows"} ${JSON.stringify(action)}; by the trade rules it is ${verdict}`);
        break;
      }
      if (mine.length > 0) {
        run.seen.set("trade:refused", (run.seen.get("trade:refused") ?? 0) + 1);
        if (++refusedInARow > 200) {
          fail(step, "Every trade offer tried was refused");
          break;
        }
        continue;
      }
    }
    refusedInARow = 0;
    run.steps.push(step);

    const snapshot = JSON.stringify(state);
    let result;
    try {
      result = applyAction(state, playerId, action);
    } catch (error) {
      fail(step, `The engine crashed: ${error instanceof Error ? error.message : String(error)}`);
      break;
    }
    if (!result.ok) {
      fail(step, `The action was offered but rejected (${result.code}): ${result.reason}`);
      break;
    }
    if (action.type === "endTurn") income.set(playerId, 0);
    for (const event of result.events) {
      if (event.type === "payment" && income.has(event.to) && !NOT_INCOME.has(event.reason)) {
        income.set(event.to, income.get(event.to)! + event.amount);
      }
    }
    const incomeProblems = result.state.players
      .filter((p) => p.incomeThisRound !== income.get(p.id))
      .map((p) => `${p.id}'s income this round is $${p.incomeThisRound}, the payments say $${income.get(p.id)}`);
    const problems = [
      ...(JSON.stringify(state) !== snapshot ? ["applyAction changed the state it was given"] : []),
      ...incomeProblems,
      ...checkStep(state, step, result.state, result.events),
      ...(extraCheck?.(state, step, result.state, result.events) ?? []),
    ];
    for (const event of result.events) {
      for (const key of featuresOf(event)) run.seen.set(key, (run.seen.get(key) ?? 0) + 1);
    }
    for (const key of stepFeatures(state, step, result.events)) run.seen.set(key, (run.seen.get(key) ?? 0) + 1);

    state = result.state;
    run.state = state;
    if (problems.length > 0) {
      for (const message of problems) fail(step, message);
      break;
    }
  }
  return run;
}

/** Replay a game's steps from the start: the result must be the same state. */
export function replayGame(plan: GamePlan, steps: readonly Step[]): GameState {
  let state = startGame(plan);
  for (const { playerId, action } of steps) {
    const result = applyAction(state, playerId, action);
    if (!result.ok) throw new Error(`Replay rejected ${JSON.stringify(action)}: ${result.reason}`);
    state = result.state;
  }
  return state;
}

/** Features that need more than one event, or the action, to see (rent with houses, repairs cards, tax choices). */
function stepFeatures(before: GameState, step: Step, events: GameEvent[]): string[] {
  const keys: string[] = [];
  if (step.action.type === "payTaxFlat") keys.push("tax:flat");
  if (step.action.type === "payTaxPercent") keys.push("tax:percent");
  const accepted = events.find((e) => e.type === "tradeAccepted");
  if (accepted?.type === "tradeAccepted") {
    const sides = [accepted.give, accepted.get];
    const moved = [
      ...accepted.give.tiles.map((index) => [index, accepted.to] as const),
      ...accepted.get.tiles.map((index) => [index, accepted.from] as const),
    ];
    if (moved.length > 0) keys.push("tradeAccepted:tiles");
    if (sides.some((side) => side.cash > 0)) keys.push("tradeAccepted:cash");
    if (sides.some((side) => side.jailCards > 0)) keys.push("tradeAccepted:jailCard");
    if (sides.every((side) => !isEmptySide(side))) keys.push("tradeAccepted:bothWays");
    if (moved.some(([index]) => before.properties[index]?.mortgaged)) keys.push("tradeAccepted:mortgaged");
    const ownerAfter = (index: number) => moved.find(([i]) => i === index)?.[1] ?? before.properties[index]?.owner;
    const completes = moved.some(([index, receiver]) => {
      const tile = BOARD[index];
      if (tile?.type !== "property") return false;
      const set = groupTiles(tile.group);
      return set.every((i) => ownerAfter(i) === receiver) && !set.every((i) => before.properties[i]?.owner === receiver);
    });
    if (completes) keys.push("tradeAccepted:completesSet");
  }
  const stage = before.turn.stage;
  if (step.action.type === "decline" && !events.some((e) => e.type === "auctionStarted")) keys.push("declined:noAuction");
  if (stage.type === "auction") {
    if (step.action.type === "bid") {
      if (stage.highBidderId !== null) keys.push("bidPlaced:outbid");
      if (step.playerId === before.players[before.currentPlayerIndex]!.id) keys.push("bidPlaced:byDecliner");
    }
    if (events.some((e) => e.type === "auctionWon" && e.playerId !== before.players[before.currentPlayerIndex]!.id)) {
      keys.push("auctionWon:byOther");
    }
  }
  events.forEach((event, i) => {
    if (event.type === "payment" && event.reason === "rent" && event.tileIndex !== undefined) {
      if ((before.properties[event.tileIndex]?.buildings ?? 0) > 0) keys.push("rent:withHouses");
    }
    if (event.type === "drewCard" && CARDS[event.deck][event.cardId]?.effect.kind === "repairs") {
      const next = events[i + 1];
      if (next?.type === "payment" && next.reason === "card") keys.push("card:repairs");
    }
  });
  return keys;
}

/** Features no game in `runs` showed (leaving out those `NOT_YET_POSSIBLE`). */
export function missingFeatures(runs: readonly GameRun[]): string[] {
  return [...FEATURES.keys()].filter((key) => !NOT_YET_POSSIBLE.has(key) && !runs.some((run) => run.seen.has(key)));
}

/** Everything wrong with one action's result. */
export function checkStep(before: GameState, step: Step, after: GameState, events: GameEvent[]): string[] {
  return [
    ...checkPlainData(after),
    ...checkMoney(before, after, events),
    ...checkState(after),
    ...checkEvents(before, step, after, events),
    ...checkOptions(after),
  ];
}

/** The state must be plain JSON data: it is saved and sent over the network. */
function checkPlainData(value: unknown, path = "state"): string[] {
  if (value === null || typeof value === "string" || typeof value === "boolean") return [];
  if (typeof value === "number") return Number.isFinite(value) ? [] : [`${path} is ${value}`];
  if (Array.isArray(value)) return value.flatMap((item, i) => checkPlainData(item, `${path}[${i}]`));
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.entries(value).flatMap(([key, item]) => checkPlainData(item, `${path}.${key}`));
  }
  return [`${path} is not plain data (${typeof value})`];
}

/** Every player's cash and the pot change by exactly the payments recorded. */
function checkMoney(before: GameState, after: GameState, events: GameEvent[]): string[] {
  const problems: string[] = [];
  const ids = new Set(before.players.map((p) => p.id));
  const expected = new Map(before.players.map((p) => [p.id, p.cash]));
  let pot = before.holidayPot;
  for (const event of events) {
    if (event.type !== "payment") continue;
    if (!Number.isInteger(event.amount) || event.amount <= 0) problems.push(`A payment of ${event.amount}`);
    if (event.from === event.to) problems.push(`A payment from ${event.from} to itself`);
    for (const [account, delta] of [
      [event.from, -event.amount],
      [event.to, event.amount],
    ] as const) {
      if (account === "pot") pot += delta;
      else if (account === "bank") continue;
      else if (!ids.has(account)) problems.push(`A payment involving unknown player ${account}`);
      else expected.set(account, expected.get(account)! + delta);
    }
  }
  for (const player of after.players) {
    if (player.cash !== expected.get(player.id)) {
      problems.push(`${player.id} has $${player.cash} but the payments explain $${expected.get(player.id)}`);
    }
  }
  if (after.holidayPot !== pot) problems.push(`The pot is $${after.holidayPot} but the payments explain $${pot}`);
  return problems;
}

/** Facts that must hold in every state. */
export function checkState(state: GameState): string[] {
  const problems: string[] = [];
  const ids = new Set(state.players.map((p) => p.id));

  if (state.status !== "playing") problems.push(`Status is ${state.status}`);
  const current = state.players[state.currentPlayerIndex];
  if (!current || current.bankrupt) problems.push("The current player is missing or bankrupt");

  for (const p of state.players) {
    if (!Number.isInteger(p.position) || p.position < 0 || p.position >= BOARD_SIZE) {
      problems.push(`${p.id} is on tile ${p.position}`);
    }
    if (!Number.isInteger(p.cash)) problems.push(`${p.id} has $${p.cash}`);
    if (p.inJail && p.position !== JAIL_INDEX) problems.push(`${p.id} is in jail but not on the Jail tile`);
    if (p.jailTurns < 0 || p.jailTurns > 2 || (!p.inJail && p.jailTurns !== 0)) {
      problems.push(`${p.id} has ${p.jailTurns} jail turns (in jail: ${p.inJail})`);
    }
    // On holiday from landing on it until the skipped turn: nothing moves them in between.
    if (p.onHoliday && (p.position !== HOLIDAY_INDEX || p.inJail)) {
      problems.push(`${p.id} is on holiday on tile ${p.position} (in jail: ${p.inJail})`);
    }
  }

  for (const deck of CARD_DECKS) {
    const held = state.players.flatMap((p) => p.jailCards).filter((d) => d === deck).length;
    const pile = state.decks[deck];
    if (new Set(pile).size !== pile.length) problems.push(`A card is twice in the ${deck} deck`);
    if (pile.length + held !== CARDS[deck].length) problems.push(`Cards are missing from the ${deck} deck`);
    if (held > 0 && pile.includes(JAIL_CARD_ID[deck])) problems.push(`A held jail card is still in the ${deck} deck`);
  }

  if (state.holidayPot < 0) problems.push(`The pot is $${state.holidayPot}`);
  if (!state.settings.holidayPot && state.holidayPot !== 0) problems.push("Money in the pot with the pot off");

  for (const tile of BOARD) {
    const property = state.properties[tile.index];
    if (!isOwnable(tile)) {
      if (property) problems.push(`${tile.name} can't be owned but has an entry`);
      continue;
    }
    if (!property) {
      problems.push(`${tile.name} has no entry`);
      continue;
    }
    if (property.owner !== null && !ids.has(property.owner)) problems.push(`${tile.name} is owned by a stranger`);
    if (property.owner === null && (property.buildings > 0 || property.mortgaged)) {
      problems.push(`${tile.name} has no owner but has buildings or a mortgage`);
    }
    if (!Number.isInteger(property.buildings) || property.buildings < 0 || property.buildings > HOTEL) {
      problems.push(`${tile.name} has ${property.buildings} buildings`);
    }
    if (property.buildings > 0) {
      if (tile.type !== "property") {
        problems.push(`${tile.name} has buildings but isn't a colour property`);
        continue;
      }
      const set = groupTiles(tile.group).map((i) => state.properties[i]!);
      if (set.some((p) => p.owner !== property.owner)) problems.push(`${tile.name} has buildings without its whole set`);
      if (set.some((p) => p.mortgaged)) problems.push(`${tile.group} has buildings and a mortgaged tile`);
      const counts = set.map((p) => p.buildings);
      if (Math.max(...counts) - Math.min(...counts) > 1) problems.push(`${tile.group} is built unevenly: ${counts}`);
    }
  }

  const { stage, doublesCount, number } = state.turn;
  if (!Number.isInteger(number) || number < 1) problems.push(`Turn number ${number}`);
  // The count reaches MAX_DOUBLES only on the roll that sends the player to jail; ending the turn resets it.
  // During a trade offer or an auction the turn is paused; `waitingFor` is what it goes back to.
  const waitingFor = stage.type === "trade" ? stage.resume : stage.type;
  const jailedForDoubles = doublesCount === MAX_DOUBLES && current?.inJail && waitingFor === "awaitingEndTurn";
  if (doublesCount < 0 || (doublesCount >= MAX_DOUBLES && !jailedForDoubles)) {
    problems.push(`${doublesCount} doubles in a row (stage ${stage.type}, in jail: ${current?.inJail})`);
  }
  if (current?.onHoliday && waitingFor !== "awaitingEndTurn") {
    problems.push(`${current.id} is on holiday but the game waits for ${stage.type}`);
  }
  if (stage.type === "trade") {
    const { offer } = stage;
    if (current?.id !== offer.from && current?.id !== offer.to) problems.push(`A trade between ${offer.from} and ${offer.to} on ${current?.id}'s turn`);
    // Nothing can change while the offer is open, so it must still be a valid one.
    for (const problem of tradeProblems(state, offer.from, offer.to, offer.give, offer.get)) {
      problems.push(`The open trade offer is not valid: ${problem}`);
    }
  }
  if (stage.type === "awaitingTaxChoice") {
    const tile = BOARD[stage.tileIndex];
    if (tile?.name !== "Income Tax" || current?.position !== tile.index) {
      problems.push(`Waiting for a tax choice on ${tile?.name} with ${current?.id} on tile ${current?.position}`);
    }
  }
  if (stage.type === "auction") {
    const tile = BOARD[stage.tileIndex];
    const leader = state.players.find((p) => p.id === stage.highBidderId);
    if (!tile || !isOwnable(tile) || state.properties[tile.index]?.owner !== null) {
      problems.push(`Auctioning ${tile?.name ?? stage.tileIndex}, which isn't for sale`);
    }
    if (!state.settings.auctions) problems.push("An auction is running with auctions off");
    if (stage.highBidderId === null) {
      if (stage.highBid !== 0) problems.push(`No bidder, but a highest bid of $${stage.highBid}`);
    } else if (!leader || leader.bankrupt) {
      problems.push(`The highest bidder ${stage.highBidderId} isn't in the game`);
    } else if (!Number.isInteger(stage.highBid) || stage.highBid < AUCTION.minBid || stage.highBid > leader.cash) {
      problems.push(`${leader.id} leads at $${stage.highBid} with $${leader.cash}`);
    }
  }
  if (stage.type === "awaitingBuyDecision") {
    const tile = BOARD[stage.tileIndex];
    if (!tile || !isOwnable(tile) || state.properties[tile.index]?.owner !== null) {
      problems.push(`Offering ${tile?.name ?? stage.tileIndex}, which isn't for sale`);
    } else if (current && current.position !== tile.index) {
      problems.push(`Offering ${tile.name} to ${current.id}, who is on tile ${current.position}`);
    }
  }
  return problems;
}

/** Each event must match the change it describes. */
function checkEvents(before: GameState, step: Step, after: GameState, events: GameEvent[]): string[] {
  const problems: string[] = [];
  const ids = new Set(after.players.map((p) => p.id));

  const actor = after.players.find((p) => p.id === step.playerId);
  if (SPENDING.has(step.action.type) && actor && actor.cash < 0) {
    problems.push(`${step.playerId} chose ${step.action.type} and was left with $${actor.cash}`);
  }

  // Choosing how to pay Income Tax pays it (nothing on 10% of $0 or less).
  if (step.action.type === "payTaxFlat" || step.action.type === "payTaxPercent") {
    const earned = before.players.find((p) => p.id === step.playerId)?.incomeThisRound ?? 0;
    const owed = step.action.type === "payTaxFlat" ? INCOME_TAX.flat : INCOME_TAX.percent(earned);
    const paid = events.filter((e) => e.type === "payment" && e.reason === "tax").length;
    if (paid !== (owed > 0 ? 1 : 0)) problems.push(`${step.action.type} on $${earned} income made ${paid} tax payments`);
  }

  events.forEach((event, i) => {
    if ("playerId" in event && !ids.has(event.playerId)) problems.push(`${event.type} names unknown ${event.playerId}`);
    const next = events[i + 1];

    // Only the owner, on their own action, can build, sell, mortgage or unmortgage, and with that same action.
    if (
      event.type === "built" ||
      event.type === "soldBuilding" ||
      event.type === "mortgaged" ||
      event.type === "unmortgaged"
    ) {
      const owner = before.properties[event.tileIndex]?.owner;
      if (owner !== event.playerId || step.playerId !== event.playerId) {
        problems.push(`${step.playerId}: ${event.type} on ${BOARD[event.tileIndex]?.name}, owned by ${owner}`);
      }
      const actionFor = { built: "build", soldBuilding: "sellBuilding", mortgaged: "mortgage", unmortgaged: "unmortgage" };
      if (step.action.type !== actionFor[event.type] || !("tileIndex" in step.action) || step.action.tileIndex !== event.tileIndex) {
        problems.push(`${event.type} on ${BOARD[event.tileIndex]?.name} came from ${JSON.stringify(step.action)}`);
      }
    }

    switch (event.type) {
      case "tradeOffered":
      case "tradeCountered": {
        const was = before.turn.stage;
        const now = after.turn.stage;
        const offering = event.type === "tradeOffered";
        const wantedAction = offering ? "offerTrade" : "counterTrade";
        if (step.action.type !== wantedAction || step.playerId !== event.from) {
          problems.push(`${event.type} by ${event.from} came from ${JSON.stringify(step)}`);
        }
        if (offering) {
          if (was.type !== "awaitingRoll" && was.type !== "awaitingEndTurn") problems.push(`A trade was offered while waiting for ${was.type}`);
          if (before.players[before.currentPlayerIndex]?.id !== event.from) problems.push(`${event.from} offered a trade on someone else's turn`);
        } else if (was.type !== "trade" || was.offer.to !== event.from || was.offer.from !== event.to) {
          problems.push(`${event.from} countered ${JSON.stringify(was)}`);
        }
        for (const problem of tradeProblems(before, event.from, event.to, event.give, event.get)) {
          problems.push(`${event.type} is against the rules: ${problem}`);
        }
        const resume = was.type === "trade" ? was.resume : was.type;
        if (
          now.type !== "trade" ||
          now.resume !== resume ||
          JSON.stringify(now.offer) !== JSON.stringify({ from: event.from, to: event.to, give: event.give, get: event.get })
        ) {
          problems.push(`After ${event.type} the game waits for ${JSON.stringify(now)}`);
        }
        // Offering and countering move nothing.
        if (JSON.stringify(before.players) !== JSON.stringify(after.players) || JSON.stringify(before.properties) !== JSON.stringify(after.properties)) {
          problems.push(`${event.type} changed players or properties`);
        }
        break;
      }
      case "tradeDeclined":
      case "tradeCancelled": {
        const was = before.turn.stage;
        const wantedAction = event.type === "tradeDeclined" ? "declineTrade" : "cancelTrade";
        const actor = event.type === "tradeDeclined" ? event.to : event.from;
        if (was.type !== "trade" || was.offer.from !== event.from || was.offer.to !== event.to) {
          problems.push(`${event.type} with ${JSON.stringify(was)} open`);
        }
        if (step.action.type !== wantedAction || step.playerId !== actor) problems.push(`${event.type} came from ${JSON.stringify(step)}`);
        if (after.turn.stage.type !== (was.type === "trade" ? was.resume : "?")) problems.push(`After ${event.type} the game waits for ${after.turn.stage.type}`);
        if (JSON.stringify(before.players) !== JSON.stringify(after.players) || JSON.stringify(before.properties) !== JSON.stringify(after.properties)) {
          problems.push(`${event.type} changed players or properties`);
        }
        break;
      }
      case "tradeAccepted": {
        const was = before.turn.stage;
        if (was.type !== "trade" || JSON.stringify(was.offer) !== JSON.stringify({ from: event.from, to: event.to, give: event.give, get: event.get })) {
          problems.push(`tradeAccepted for ${JSON.stringify(event)} with ${JSON.stringify(was)} open`);
          break;
        }
        if (step.action.type !== "acceptTrade" || step.playerId !== event.to) problems.push(`tradeAccepted came from ${JSON.stringify(step)}`);
        for (const problem of tradeProblems(before, event.from, event.to, event.give, event.get)) {
          problems.push(`An accepted trade is against the rules: ${problem}`);
        }
        if (after.turn.stage.type !== was.resume) problems.push(`After a trade the game waits for ${after.turn.stage.type}, not ${was.resume}`);
        // Tiles: exactly the traded ones changed owner; buildings and mortgages stayed as they were.
        const newOwner = new Map<number, PlayerId>([
          ...event.give.tiles.map((i) => [i, event.to] as const),
          ...event.get.tiles.map((i) => [i, event.from] as const),
        ]);
        for (const [index, now] of Object.entries(after.properties)) {
          const was2 = before.properties[Number(index)]!;
          const expectedOwner = newOwner.get(Number(index)) ?? was2.owner;
          if (now.owner !== expectedOwner || now.buildings !== was2.buildings || now.mortgaged !== was2.mortgaged) {
            problems.push(`After the trade ${BOARD[Number(index)]?.name} is ${JSON.stringify(now)}, expected owner ${expectedOwner} and ${JSON.stringify({ buildings: was2.buildings, mortgaged: was2.mortgaged })}`);
          }
        }
        // Jail cards: the first ones held change hands.
        const a = before.players.find((p) => p.id === event.from)!;
        const b = before.players.find((p) => p.id === event.to)!;
        const wantA = [...a.jailCards.slice(event.give.jailCards), ...b.jailCards.slice(0, event.get.jailCards)];
        const wantB = [...b.jailCards.slice(event.get.jailCards), ...a.jailCards.slice(0, event.give.jailCards)];
        const gotA = after.players.find((p) => p.id === event.from)!.jailCards;
        const gotB = after.players.find((p) => p.id === event.to)!.jailCards;
        if (JSON.stringify(gotA) !== JSON.stringify(wantA) || JSON.stringify(gotB) !== JSON.stringify(wantB)) {
          problems.push(`Jail cards after the trade: ${JSON.stringify([gotA, gotB])}, expected ${JSON.stringify([wantA, wantB])}`);
        }
        // Cash: exactly the two payments (if any) follow.
        const expectedPayments = [
          ...(event.give.cash > 0 ? [{ from: event.from, to: event.to, amount: event.give.cash }] : []),
          ...(event.get.cash > 0 ? [{ from: event.to, to: event.from, amount: event.get.cash }] : []),
        ];
        const payments = events.filter((e) => e.type === "payment");
        if (
          payments.length !== expectedPayments.length ||
          payments.some((e, k) => e.type !== "payment" || e.reason !== "trade" || e.from !== expectedPayments[k]!.from || e.to !== expectedPayments[k]!.to || e.amount !== expectedPayments[k]!.amount)
        ) {
          problems.push(`A trade's payments were ${JSON.stringify(payments)}, expected ${JSON.stringify(expectedPayments)}`);
        }
        break;
      }
      case "declined": {
        // With auctions on the declined tile goes up for auction at once; with them off it stays with the bank.
        const started = next?.type === "auctionStarted" && next.tileIndex === event.tileIndex;
        if (started !== after.settings.auctions) {
          problems.push(`A tile was declined with auctions ${after.settings.auctions ? "on" : "off"}, auction started: ${started}`);
        }
        if (started && (after.turn.stage.type !== "auction" || after.turn.stage.tileIndex !== event.tileIndex)) {
          problems.push(`An auction started on ${BOARD[event.tileIndex]?.name} but the game doesn't wait for one`);
        }
        break;
      }
      case "auctionStarted": {
        const stage = after.turn.stage;
        if (step.action.type !== "decline") problems.push(`An auction started after ${step.action.type}`);
        if (stage.type !== "auction" || stage.highBid !== 0 || stage.highBidderId !== null) {
          problems.push(`A new auction on ${BOARD[event.tileIndex]?.name} isn't empty: ${JSON.stringify(stage)}`);
        }
        break;
      }
      case "bidPlaced": {
        const was = before.turn.stage;
        const now = after.turn.stage;
        const bidder = before.players.find((p) => p.id === event.playerId);
        if (was.type !== "auction" || now.type !== "auction") {
          problems.push("A bid outside an auction");
          break;
        }
        const least = was.highBidderId === null ? AUCTION.minBid : was.highBid + AUCTION.minRaise;
        if (event.amount < least) problems.push(`A bid of $${event.amount}, below the least ($${least})`);
        if (event.amount > (bidder?.cash ?? 0)) problems.push(`${event.playerId} bid $${event.amount} with $${bidder?.cash}`);
        if (was.highBidderId === event.playerId) problems.push(`${event.playerId} outbid themselves`);
        if (step.action.type !== "bid" || step.action.amount !== event.amount || step.playerId !== event.playerId) {
          problems.push(`A bid of $${event.amount} by ${event.playerId} came from ${JSON.stringify(step)}`);
        }
        if (now.highBid !== event.amount || now.highBidderId !== event.playerId || now.tileIndex !== was.tileIndex) {
          problems.push(`After a bid of $${event.amount} by ${event.playerId} the auction says ${JSON.stringify(now)}`);
        }
        break;
      }
      case "auctionWon": {
        const was = before.turn.stage;
        const tile = BOARD[event.tileIndex];
        if (was.type !== "auction" || step.action.type !== "closeAuction") {
          problems.push(`An auction was won on ${step.action.type}`);
          break;
        }
        if (was.highBidderId !== event.playerId || was.highBid !== event.price || was.tileIndex !== event.tileIndex) {
          problems.push(`${event.playerId} won ${tile?.name} at $${event.price}, but the auction said ${JSON.stringify(was)}`);
        }
        if (before.properties[event.tileIndex]?.owner !== null || after.properties[event.tileIndex]?.owner !== event.playerId) {
          problems.push(`${event.playerId} won ${tile?.name} but owns it: ${after.properties[event.tileIndex]?.owner}`);
        }
        const winner = after.players.find((p) => p.id === event.playerId);
        if (winner && winner.cash < 0) problems.push(`${event.playerId} won an auction and was left with $${winner.cash}`);
        if (
          next?.type !== "payment" ||
          next.reason !== "auction" ||
          next.from !== event.playerId ||
          next.to !== "bank" ||
          next.amount !== event.price ||
          next.tileIndex !== event.tileIndex
        ) {
          problems.push(`Winning ${tile?.name} wasn't followed by its payment`);
        }
        problems.push(...checkAfterAuction(before, after));
        break;
      }
      case "auctionUnsold": {
        const was = before.turn.stage;
        if (was.type !== "auction" || was.highBidderId !== null || step.action.type !== "closeAuction") {
          problems.push(`An auction ended unsold after ${JSON.stringify(step.action)} with ${JSON.stringify(was)}`);
        }
        if (after.properties[event.tileIndex]?.owner !== null) problems.push(`${BOARD[event.tileIndex]?.name} has an owner after an unsold auction`);
        problems.push(...checkAfterAuction(before, after));
        break;
      }
      case "bought": {
        const tile = BOARD[event.tileIndex];
        if (after.properties[event.tileIndex]?.owner !== event.playerId) {
          problems.push(`${event.playerId} bought ${tile?.name} but doesn't own it`);
        }
        if (!tile || !isOwnable(tile) || event.price !== tile.price) problems.push(`Bought ${tile?.name} at $${event.price}`);
        break;
      }
      case "built": {
        const tile = BOARD[event.tileIndex];
        const was = before.properties[event.tileIndex]?.buildings ?? 0;
        const now = after.properties[event.tileIndex]?.buildings;
        if (tile?.type !== "property") {
          problems.push(`Built on ${tile?.name}, which isn't a colour property`);
          break;
        }
        if (now !== event.buildings || now !== was + 1) {
          problems.push(`Built on ${tile.name}: it had ${was}, the event says ${event.buildings}, it has ${now}`);
        }
        if (event.cost !== tile.houseCost) problems.push(`Building on ${tile.name} cost $${event.cost}, not $${tile.houseCost}`);
        if (
          next?.type !== "payment" ||
          next.reason !== "building" ||
          next.from !== event.playerId ||
          next.to !== "bank" ||
          next.amount !== tile.houseCost
        ) {
          problems.push(`Building on ${tile.name} wasn't followed by its payment`);
        }
        break;
      }
      case "soldBuilding": {
        const tile = BOARD[event.tileIndex];
        const was = before.properties[event.tileIndex]?.buildings ?? 0;
        const now = after.properties[event.tileIndex]?.buildings;
        if (tile?.type !== "property") {
          problems.push(`Sold a building on ${tile?.name}, which isn't a colour property`);
          break;
        }
        if (now !== event.buildings || now !== was - 1) {
          problems.push(`Sold on ${tile.name}: it had ${was}, the event says ${event.buildings}, it has ${now}`);
        }
        const value = expectedSale(tile.houseCost);
        if (event.amount !== value) problems.push(`A building on ${tile.name} sold for $${event.amount}, not $${value}`);
        if (
          next?.type !== "payment" ||
          next.reason !== "buildingSale" ||
          next.from !== "bank" ||
          next.to !== event.playerId ||
          next.amount !== value
        ) {
          problems.push(`Selling on ${tile.name} wasn't followed by its payment`);
        }
        break;
      }
      case "mortgaged":
      case "unmortgaged": {
        const tile = BOARD[event.tileIndex];
        if (!tile || !isOwnable(tile)) {
          problems.push(`${event.type} on ${tile?.name}, which can't be owned`);
          break;
        }
        const mortgaging = event.type === "mortgaged";
        if (before.properties[tile.index]?.mortgaged !== !mortgaging || after.properties[tile.index]?.mortgaged !== mortgaging) {
          problems.push(`${event.type} on ${tile.name}, but it went from ${before.properties[tile.index]?.mortgaged} to ${after.properties[tile.index]?.mortgaged}`);
        }
        const amount = mortgaging ? event.amount : event.cost;
        const expected = mortgaging ? expectedMortgage(tile.price) : expectedUnmortgage(tile.price);
        if (amount !== expected) problems.push(`${event.type} on ${tile.name} for $${amount}, not $${expected}`);
        const [from, to] = mortgaging ? ["bank", event.playerId] : [event.playerId, "bank"];
        if (
          next?.type !== "payment" ||
          next.reason !== (mortgaging ? "mortgage" : "unmortgage") ||
          next.from !== from ||
          next.to !== to ||
          next.amount !== expected
        ) {
          problems.push(`${event.type} on ${tile.name} wasn't followed by its payment`);
        }
        break;
      }
      case "payment": {
        // Start: the move just before says whether the player passed or landed on it.
        if (event.reason === "passedStart" || event.reason === "landedOnStart") {
          const move = events[i - 1];
          const landed = move?.type === "moved" && move.to === 0;
          const expected = event.reason === "landedOnStart" ? LAND_ON_START : PASS_START;
          if (move?.type !== "moved" || move.playerId !== event.to || landed !== (event.reason === "landedOnStart")) {
            problems.push(`${event.reason} after ${JSON.stringify(move)}`);
          }
          if (event.amount !== expected) problems.push(`${event.reason} paid $${event.amount}, not $${expected}`);
        }
        if (event.reason === "auction" && step.action.type !== "closeAuction") {
          problems.push(`An auction payment after ${step.action.type}`);
        }
        // Taxes: Income Tax only once the player chose how, at the amount chosen.
        if (event.reason === "tax") {
          const tile = event.tileIndex === undefined ? undefined : BOARD[event.tileIndex];
          const payer = before.players.find((p) => p.id === event.from);
          let expected: number | undefined;
          if (tile?.name === "Luxury Tax") expected = LUXURY_TAX;
          else if (tile?.name === "Income Tax" && step.action.type === "payTaxFlat") expected = INCOME_TAX.flat;
          else if (tile?.name === "Income Tax" && step.action.type === "payTaxPercent") {
            expected = INCOME_TAX.percent(payer?.incomeThisRound ?? 0);
          }
          if (event.amount !== expected) {
            problems.push(`Tax on ${tile?.name} was $${event.amount} after ${step.action.type}, expected $${expected}`);
          }
        }
        // Rent is the engine's own quote: landing changes no buildings, owners or jail stays of owners.
        if (event.reason === "rent" && event.tileIndex !== undefined) {
          const tile = BOARD[event.tileIndex];
          const quote = tile && isOwnable(tile) ? rentQuote(after, tile) : null;
          if (!quote || quote.amount !== event.amount) {
            problems.push(`Rent on ${tile?.name} was $${event.amount}, the quote says $${quote?.amount}`);
          }
          if (after.properties[event.tileIndex]?.owner !== event.to) problems.push(`Rent on ${tile?.name} paid to non-owner`);
        }
        break;
      }
      case "rentWaived": {
        const tile = BOARD[event.tileIndex];
        const quote = tile && isOwnable(tile) ? rentQuote(after, tile) : null;
        if (quote?.type !== "waived" || quote.reason !== event.reason) {
          problems.push(`Rent on ${tile?.name} waived (${event.reason}) but the quote is ${JSON.stringify(quote)}`);
        }
        break;
      }
      case "drewCard": {
        const effect = CARDS[event.deck][event.cardId]?.effect;
        if (effect?.kind === "repairs") {
          let cost = 0;
          for (const property of Object.values(after.properties)) {
            if (property.owner !== event.playerId) continue;
            cost += property.buildings === HOTEL ? effect.perHotel : property.buildings * effect.perHouse;
          }
          const paid = next?.type === "payment" && next.reason === "card" && next.from === event.playerId ? next.amount : 0;
          if (paid !== cost) problems.push(`A repairs card charged $${paid} for buildings worth $${cost}`);
        }
        break;
      }
      case "wentOnHoliday": {
        const p = after.players.find((pl) => pl.id === event.playerId);
        if (p?.position !== HOLIDAY_INDEX) problems.push(`${event.playerId} went on holiday on tile ${p?.position}`);
        // Doubles only cancel the extra roll; any other roll also costs the next turn.
        const roll = after.turn.lastRoll;
        const doubles = roll !== null && roll[0] === roll[1];
        if (event.missesNextTurn === doubles || p?.onHoliday !== event.missesNextTurn) {
          problems.push(`Holiday after ${JSON.stringify(roll)}: misses next turn ${event.missesNextTurn}, on holiday ${p?.onHoliday}`);
        }
        if (after.turn.stage.type !== "awaitingEndTurn") problems.push(`A holiday didn't end ${event.playerId}'s turn`);
        break;
      }
      case "turnSkipped": {
        const was = before.players.find((pl) => pl.id === event.playerId);
        const now = after.players.find((pl) => pl.id === event.playerId);
        if (!was?.onHoliday || now?.onHoliday) problems.push(`${event.playerId}'s turn was skipped without a holiday`);
        if (step.action.type !== "endTurn") problems.push(`A turn was skipped on ${step.action.type}`);
        break;
      }
      case "wentToJail": {
        const p = after.players.find((pl) => pl.id === event.playerId);
        if (!p?.inJail) problems.push(`${event.playerId} went to jail but isn't in jail`);
        break;
      }
    }
  });
  return problems;
}

/** When an auction ends the turn goes on as it would have after a plain decline: a roll after doubles, else the end of the turn. */
function checkAfterAuction(before: GameState, after: GameState): string[] {
  const current = before.players[before.currentPlayerIndex]!;
  const expected = before.turn.rollAgain && !current.inJail ? "awaitingRoll" : "awaitingEndTurn";
  return after.turn.stage.type === expected
    ? []
    : [`After an auction the game waits for ${after.turn.stage.type}, not ${expected} (roll again: ${before.turn.rollAgain})`];
}

/** The current player must have something to do, and nobody else anything. */
function checkOptions(state: GameState): string[] {
  const problems: string[] = [];
  const current = state.players[state.currentPlayerIndex];
  if (!current) return problems;
  const available = availableActions(state, current.id);
  if (available.length === 0) problems.push(`${current.id} is stuck at ${state.turn.stage.type}`);
  for (const type of TILE_ACTION_TYPES) {
    if (available.includes(type) !== actionTiles(state, current.id, type).length > 0) {
      problems.push(`${type} is listed or not, but its tiles say otherwise`);
    }
  }
  const stage = state.turn.stage;
  const auction = stage.type === "auction" ? stage : null;
  const trade = stage.type === "trade" ? stage : null;
  for (const other of state.players) {
    if (other.id === current.id && !auction && !trade) continue;
    const actions = availableActions(state, other.id);
    if (trade) {
      // While an offer is open: the player it is made to may accept, decline or counter; the one who made it may cancel; nobody else does anything.
      const answering = other.id === trade.offer.to;
      const offering = other.id === trade.offer.from;
      for (const type of ["acceptTrade", "declineTrade"] as const) {
        if (actions.includes(type) !== answering) problems.push(`${other.id}: ${type} is ${actions.includes(type)} for ${answering ? "the player answering" : "someone else"}`);
      }
      if (actions.includes("counterTrade") && !answering) problems.push(`${other.id} can counter an offer made to someone else`);
      if (actions.includes("cancelTrade") !== offering) problems.push(`${other.id}: cancelTrade is ${actions.includes("cancelTrade")} for ${offering ? "the player who offered" : "someone else"}`);
      const allowed = answering ? ["acceptTrade", "declineTrade", "counterTrade"] : offering ? ["cancelTrade"] : [];
      if (actions.some((a) => !allowed.includes(a))) problems.push(`${other.id} can do more than answer or cancel during a trade offer: ${actions}`);
      continue;
    }
    if (!auction) {
      if (actions.length > 0) problems.push(`${other.id} can act during ${current.id}'s turn`);
      continue;
    }
    // In an auction every player still in the game may close it, and bid unless they lead or can't afford the least.
    const least = auction.highBidderId === null ? AUCTION.minBid : auction.highBid + AUCTION.minRaise;
    const mayBid = !other.bankrupt && other.id !== auction.highBidderId && other.cash >= least;
    if (actions.includes("closeAuction") === other.bankrupt) problems.push(`${other.id}: closing the auction is ${actions.includes("closeAuction")}`);
    if (actions.includes("bid") !== mayBid) problems.push(`${other.id} with $${other.cash} may bid: ${mayBid}, the engine says ${actions.includes("bid")}`);
    if (other.id !== current.id && actions.some((a) => a !== "bid" && a !== "closeAuction")) {
      problems.push(`${other.id} can do more than bid or close during an auction: ${actions}`);
    }
  }
  // On their own turn, with nothing open, a player who could trade with someone can offer one.
  if (!auction && !trade && (stage.type === "awaitingRoll" || stage.type === "awaitingEndTurn")) {
    const someone = state.players.some((p) => p.id !== current.id && !p.bankrupt);
    if (available.includes("offerTrade") && !someone) problems.push("offerTrade is listed with no other players in the game");
  }
  return problems;
}
