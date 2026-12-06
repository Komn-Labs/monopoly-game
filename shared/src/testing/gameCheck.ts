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
import { actionTiles, applyAction, availableActions } from "../applyAction.js";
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
import type { GameState, PlayerId } from "../types.js";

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
const NOT_INCOME: ReadonlySet<PaymentReason> = new Set(["mortgage"]);
const LUXURY_TAX = 100;
const HOLIDAY_INDEX = BOARD.findIndex((tile) => tile.type === "holiday");

/** Auctions: the first bid is at least $10, each next bid at least $10 more. */
const AUCTION = { minBid: 10, minRaise: 10 };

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

/**
 * An allowed action for `playerId`, chosen with `random` (0 ≤ r < 1): first a
 * type from `availableActions`, then, for a tile action, one of its tiles.
 * Null when nothing is allowed.
 */
export function randomAction(state: GameState, playerId: PlayerId, random: () => number): GameAction | null {
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  const types = availableActions(state, playerId);
  if (types.length === 0) return null;
  const type = pick(types);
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
 * any player still in the game may bid or close it. Null when nobody can act.
 */
export function randomStep(state: GameState, random: () => number): Step | null {
  const current = state.players[state.currentPlayerIndex]!;
  const candidates =
    state.turn.stage.type === "auction" ? state.players.filter((p) => !p.bankrupt) : [current];
  const actors = candidates.filter((p) => availableActions(state, p.id).length > 0);
  if (actors.length === 0) return null;
  const actor = actors[Math.floor(random() * actors.length)]!;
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
  const jailedForDoubles = doublesCount === MAX_DOUBLES && current?.inJail && stage.type === "awaitingEndTurn";
  if (doublesCount < 0 || (doublesCount >= MAX_DOUBLES && !jailedForDoubles)) {
    problems.push(`${doublesCount} doubles in a row (stage ${stage.type}, in jail: ${current?.inJail})`);
  }
  if (current?.onHoliday && stage.type !== "awaitingEndTurn") {
    problems.push(`${current.id} is on holiday but the game waits for ${stage.type}`);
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
  const auction = state.turn.stage.type === "auction" ? state.turn.stage : null;
  for (const other of state.players) {
    if (other.id === current.id && !auction) continue;
    const actions = availableActions(state, other.id);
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
  return problems;
}
