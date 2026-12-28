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
  isOfferActionType,
  isTileActionType,
  isTradeActionType,
  type GameAction,
  type GameActionType,
  type GameEvent,
  type JailReason,
  type LeftJailHow,
  type PaymentReason,
  type RentWaivedReason,
  TILE_ACTION_TYPES,
} from "../actions.js";
import { actionOffers, actionRejection, actionTiles, applyAction, availableActions } from "../applyAction.js";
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
import { TURN_LIMIT_PER_PLAYER, type GameSettings } from "../config.js";
import { REMOVAL_REASONS, SERVER_ID } from "../types.js";
import { kickVoters, openKickVote } from "../rules/kick.js";
import { clonePlain } from "../clone.js";
import { createGame } from "../createGame.js";
import { nextRandom, seedRng } from "../rng.js";
import { isThemeId } from "../themes.js";
import { plainTileName } from "../words.js";
import { minimumBid } from "../rules/auction.js";
import { rentQuote } from "../rules/rent.js";
import { MAX_DOUBLES } from "../rules/roll.js";
import { finalPlaces } from "../rules/winning.js";
import type { ChancePoint, GameState, PlayerId, TradeOffer, TradeSide } from "../types.js";

// ---------------------------------------------------------------------------
// Features: everything the engine can do, as seen in its events.
// ---------------------------------------------------------------------------

const EVENTS: Record<GameEvent["type"], string> = {
  turnStarted: "the turn passes to the next player",
  diceRolled: "dice are rolled",
  moved: "a piece moves",
  payment: "money changes hands",
  debtOwed: "a player can't pay in full",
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
  wentBankrupt: "a player goes bankrupt",
  playerRemoved: "a player is taken out of an online game",
  kickOpened: "the server opens a vote to kick a player who isn't playing",
  kickVoted: "a player votes to kick the player whose turn it is",
  kickClosed: "a vote to kick closed because the player played",
  turnLimitReached: "the turn limit ends a game, and the richest player wins",
  onlyBotsLeft: "the last person goes out and only bots are left: the game ends, and the richest wins",
  gameOver: "a game ends with a winner",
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
  bankruptcy: "a leaving player's cash going to the bank",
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
  ["deck:newRound", "a deck starting a new round after all its cards were drawn"],
  ["deck:newRoundJailCardHeld", "a deck starting a new round without the jail card a player holds"],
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
  ["tradeCancelled:withdrawn", "an offer withdrawn by the player who made it"],
  ["tradeCancelled:automatic", "an offer cancelled because it could no longer be made"],
  ["tradeAccepted:otherTurn", "a trade accepted on a third player's turn"],
  ["tradeAccepted:midMove", "a trade accepted while a buy or tax choice waits"],
  ["trade:severalWaiting", "several offers waiting at once"],
  ["trade:waitingAtTurnEnd", "a turn ending with an offer still waiting"],
  ["trade:waitingInAuction", "an auction run with an offer waiting"],
  ["payment:ofDebt", "money owed being paid"],
  ["debtOwed:toPlayer", "owing another player"],
  ["debtOwed:toBank", "owing the bank"],
  ["debtOwed:toPot", "owing the Holiday pot"],
  ["debt:offTurn", "owing money on someone else's turn"],
  ["debt:blocksTurn", "the turn waiting for a debtor to raise money"],
  ["debt:raisedByMortgage", "a debtor mortgaging to pay"],
  ["debt:raisedBySale", "a debtor selling a house to pay"],
  ["debt:raisedByTrade", "a trade whose cash pays a debt"],
  ["debt:paidOff", "a debt paid off completely"],
  ["wentBankrupt:toPlayer", "a bankrupt player's property going to the player owed"],
  ["wentBankrupt:toBank", "a bankrupt player's property going back to the bank"],
  ["wentBankrupt:withoutDebt", "a player going bankrupt while owing nothing"],
  ["wentBankrupt:wasOwed", "debts to a bankrupt player being struck off"],
  ["wentBankrupt:mortgaged", "a mortgaged tile passing to a creditor"],
  ["wentBankrupt:buildings", "houses cleared when a player goes bankrupt"],
  ["wentBankrupt:jailCard", "a bankrupt player's jail card going back"],
  ["wentBankrupt:atChoice", "bankruptcy while a buy or tax choice waits"],
  ["gameOver:wasOwed", "winning as the player who was owed"],
  ["gameOver:toBank", "winning when the last opponent's property goes to the bank"],
  ["gameOver:winnerOwes", "winning while still owing"],
  ["gameOver:manyPlayers", "a game of more than two players ending"],
  ["debt:chain", "money paid to a debtor going straight on to what they owe"],
  ["jail:waitsForFine", "a player kept in jail until the fine is paid"],
  ["jail:freedByRaising", "a player leaving jail once the money is raised"],
  ["jail:bankruptWaiting", "a player going bankrupt instead of paying the jail fine"],
  ["playerRemoved:onTurn", "a player removed on their own turn, which passes"],
  ["playerRemoved:offTurn", "a player removed on someone else's turn"],
  ["playerRemoved:highBidder", "the highest bidder removed, their bid withdrawn"],
  ["playerRemoved:ownAuction", "the player whose tile is auctioned removed, which ends the auction"],
  ["playerRemoved:wasOwed", "debts to a removed player being struck off"],
  ["gameOver:afterRemoval", "a game won because the last opponent was removed"],
  ["playerRemoved:kicked", "a player kicked when every other player agreed"],
  ["kick:closedByMove", "a vote to kick closed by the player's own move, with votes cast"],
  ["kick:settledByLeaving", "a vote that became unanimous because a player who hadn't voted left"],
  ["closeAuction:byServer", "the server closing an auction"],
  ["onlyBotsLeft:afterBankruptcy", "the last person going bankrupt, leaving only bots"],
  ["onlyBotsLeft:afterRemoval", "the last person being taken out of an online game, leaving only bots"],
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
      if (event.debt) keys.push("payment:ofDebt");
      break;
    case "debtOwed":
      keys.push(event.to === "bank" ? "debtOwed:toBank" : event.to === "pot" ? "debtOwed:toPot" : "debtOwed:toPlayer");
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
const INCOME_TAX_INDEX = 4;
const LUXURY_TAX_INDEX = 38;
/** The third failed roll for doubles is the last: the fine is then due. */
const JAIL_TRIES = 3;
/** The jail fine is $50. */
const FINE = 50;
const HOLIDAY_INDEX = BOARD.findIndex((tile) => tile.type === "holiday");

/** Auctions: the first bid is at least $2, each next bid at least $2 more. */
const AUCTION = { minBid: 2, minRaise: 2 };

/** How often the server takes a player out of the game instead of the next step (rare, or games would end at once). */
const REMOVE_CHANCE = 0.002;
/** The same, while someone holds the highest bid or is owed money. */
const RARE_REMOVE_CHANCE = 0.15;
/** In games with bots: how often the server takes a person out instead of the next step. */
const PERSON_LEAVES_CHANCE = 0.004;
/** How often the server, not a player, closes an auction that is running. */
const SERVER_CLOSES_CHANCE = 0.2;
/** How often the server opens a vote to kick the current player, and how often, while one is open, another player votes. */
const OPEN_KICK_CHANCE = 0.004;
/** The same in the games made for kicks. */
const OFTEN_OPEN_KICK_CHANCE = 0.06;
const VOTE_KICK_CHANCE = 0.5;
const LEAVES_BEFORE_VOTING_CHANCE = 0.3;

/** How often a player who could offer a trade actually does (otherwise trades would swamp the games). */
const TRADE_CHANCE = 0.1;
/**
 * How often a player who could play on goes bankrupt instead (rare, or games
 * would end at once), more often at a buy or tax choice, which comes up less.
 */
const QUIT_CHANCE = 0.002;
const QUIT_AT_CHOICE_CHANCE = 0.015;
/** A player with houses quits more often too, so clearing them is seen. */
const QUIT_WITH_HOUSES_CHANCE = 0.008;
/** How often, when offers are waiting, the next action answers or withdraws one. */
const ANSWER_CHANCE = 0.12;

const owedBy = (state: GameState, playerId: PlayerId) =>
  state.debts.filter((d) => d.from === playerId).reduce((sum, d) => sum + d.amount, 0);

/** Whether a player has a house to sell or a tile to mortgage. */
const canRaise = (state: GameState, playerId: PlayerId) =>
  Object.values(state.properties).some((p) => p.owner === playerId && (p.buildings > 0 || !p.mortgaged));

/** Debt rule: on their turn a player who owes pays, or goes bankrupt, before anything else. */
const mustRaise = (state: GameState) => owedBy(state, state.players[state.currentPlayerIndex]!.id) > 0;

/**
 * Win chances, as SPEC.md writes them: total value (cash, tiles at price or half
 * if mortgaged, buildings at cost, less debts) plus the rent expected from each
 * opponent over 5 laps (one landing per 7 laps), as a share of everyone's.
 */
function expectedChances(state: GameState): number[] {
  const inGame = state.players.filter((p) => !p.bankrupt);
  const strength = state.players.map((p) => {
    if (p.bankrupt) return 0;
    const mine = BOARD.filter(isOwnable).filter((tile) => state.properties[tile.index]!.owner === p.id);
    let value = p.cash - owedBy(state, p.id);
    let rent = 0;
    for (const tile of mine) {
      const { mortgaged, buildings } = state.properties[tile.index]!;
      value += mortgaged ? expectedMortgage(tile.price) : tile.price;
      if (tile.type === "property") value += tile.houseCost * buildings;
      if (mortgaged) continue;
      const alike = mine.filter((other) => other.type === tile.type).length;
      if (tile.type === "station") rent += [25, 50, 100, 200][alike - 1]!;
      else if (tile.type === "utility") rent += [4, 10][alike - 1]! * 7;
      else {
        const wholeSet = groupTiles(tile.group).every((i) => state.properties[i]!.owner === p.id);
        rent += buildings > 0 ? tile.rent[buildings]! : tile.rent[0] * (wholeSet && state.settings.doubleRentOnFullSet ? 2 : 1);
      }
    }
    return Math.max(0, value + (rent * (inGame.length - 1) * 5) / 7);
  });
  const total = strength.reduce((sum, s) => sum + s, 0);
  return state.players.map((p, i) => (total > 0 ? strength[i]! / total : p.bankrupt ? 0 : 1 / inGame.length));
}

const close = (a: number[], b: number[]) => a.length === b.length && a.every((n, i) => Math.abs(n - b[i]!) < 1e-9);

/** The history gains one point exactly when a turn starts or the game ends, and keeps the old ones. */
function checkHistory(before: GameState, after: GameState, events: GameEvent[]): string[] {
  const grows = events.some((e) => e.type === "turnStarted" || e.type === "gameOver");
  // A turn that starts and then a game ended by "only bots left" in the same action: two points.
  const want = before.history.length + (events.some((e) => e.type === "turnStarted") ? 1 : 0) + (events.some((e) => e.type === "gameOver") ? 1 : 0);
  if (after.history.length !== want) return [`The history has ${after.history.length} points, expected ${want}`];
  const same = (a: ChancePoint, b: ChancePoint) => a.turn === b.turn && a.chances.every((n, i) => n === b.chances[i]);
  if (!before.history.every((point, i) => same(point, after.history[i]!))) {
    return ["Old points of the history changed"];
  }
  if (!grows) return [];
  const point = after.history.at(-1)!;
  const chances = expectedChances(after);
  if (point.turn !== after.turn.number || !close(point.chances, chances)) {
    return [`The history says turn ${point.turn}: ${point.chances}, expected turn ${after.turn.number}: ${chances}`];
  }
  return [];
}

/** Bankruptcy: property goes to the player owed longest, or to the bank when no player is owed. */
const creditorOf = (state: GameState, playerId: PlayerId): string | null =>
  state.debts.find((d) => d.from === playerId && d.to !== "bank" && d.to !== "pot")?.to ?? null;

/**
 * Any player may go bankrupt on their turn (not in an auction), but one owing a
 * player only once nothing is left to sell or mortgage; and never the last one.
 */
function mayGoBankrupt(state: GameState, playerId: PlayerId): boolean {
  if (state.status === "finished" || state.turn.stage.type === "auction" || state.players.filter((p) => !p.bankrupt).length < 2) return false;
  return creditorOf(state, playerId) === null || !canRaise(state, playerId);
}

/** What waits for the money: everything that plays on or spends. */
const PLAYS_ON: ReadonlySet<string> = new Set([
  "roll", "buy", "decline", "payJailFine", "useJailCard", "endTurn", "payTaxFlat", "payTaxPercent", "build", "unmortgage",
]);

/** One amount charged: what was paid at once plus what was left owing. Payments of old debts aren't charges. */
interface Charge {
  /** The index of its first event. */
  at: number;
  from: string;
  to: string;
  reason: PaymentReason;
  tileIndex?: number;
  amount: number;
}

function charges(events: GameEvent[]): Charge[] {
  const found: Charge[] = [];
  let paidNow: Charge | null = null;
  events.forEach((event, at) => {
    if (event.type === "payment" && !event.debt) {
      const { from, to, reason, tileIndex, amount } = event;
      paidNow = { at, from, to, reason, tileIndex, amount };
      found.push(paidNow);
      return;
    }
    if (event.type === "debtOwed") {
      const { from, to, reason, tileIndex, amount } = event;
      // The part left owing follows straight after the part paid.
      if (paidNow && paidNow.at === at - 1 && paidNow.from === from && paidNow.to === to && paidNow.reason === reason) {
        paidNow.amount += amount;
      } else {
        found.push({ at, from, to, reason, tileIndex, amount });
      }
    }
    paidNow = null;
  });
  return found;
}

/**
 * The debts change exactly as the events say: a player owes only once their
 * cash is gone, and pays the oldest debt first with all the cash they have.
 */
function checkDebtList(before: GameState, after: GameState, events: GameEvent[]): string[] {
  const problems: string[] = [];
  const cash = new Map<string, number>(before.players.map((p) => [p.id, p.cash]));
  const debts = before.debts.map((d) => ({ ...d }));
  for (const event of events) {
    if (event.type === "wentBankrupt" || event.type === "playerRemoved") {
      // Debts from and to the player who left are struck off.
      for (let i = debts.length - 1; i >= 0; i--) {
        if (debts[i]!.from === event.playerId || debts[i]!.to === event.playerId) debts.splice(i, 1);
      }
    }
    if (event.type === "debtOwed") {
      if (cash.get(event.from) !== 0) problems.push(`${event.from} owes money while holding $${cash.get(event.from)}`);
      if (!Number.isInteger(event.amount) || event.amount <= 0) problems.push(`A debt of ${event.amount}`);
      const { type: _type, ...debt } = event;
      debts.push(debt);
    }
    if (event.type !== "payment") continue;
    if (event.debt) {
      const oldest = debts.find((d) => d.from === event.from);
      const due = Math.min(cash.get(event.from) ?? 0, oldest?.amount ?? 0);
      if (!oldest || oldest.to !== event.to || oldest.reason !== event.reason || oldest.tileIndex !== event.tileIndex || due !== event.amount) {
        problems.push(`${event.from} paid $${event.amount} of a debt to ${event.to}; their oldest is ${JSON.stringify(oldest)} with $${cash.get(event.from)}`);
      } else {
        oldest.amount -= event.amount;
        if (oldest.amount === 0) debts.splice(debts.indexOf(oldest), 1);
      }
    }
    if (cash.has(event.from)) cash.set(event.from, cash.get(event.from)! - event.amount);
    if (cash.has(event.to)) cash.set(event.to, cash.get(event.to)! + event.amount);
  }
  if (JSON.stringify(debts) !== JSON.stringify(after.debts)) {
    problems.push(`The debts are ${JSON.stringify(after.debts)}, the events say ${JSON.stringify(debts)}`);
  }
  return problems;
}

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
    // Giving no cash is always fine, even for a player with none.
    if (side.cash > 0 && side.cash > giver.cash) problems.push(`${giver.id} gives $${side.cash} with $${giver.cash}`);
    if (side.jailCards > giver.jailCards.length) problems.push(`${giver.id} gives ${side.jailCards} jail cards with ${giver.jailCards.length}`);
    if (new Set(side.tiles).size !== side.tiles.length) problems.push(`${giver.id} gives a tile twice`);
    for (const index of side.tiles) {
      const tile = BOARD[index];
      if (!tile || !isOwnable(tile)) problems.push(`${giver.id} gives ${plainTileName(index)}, which can't be owned`);
      else if (state.properties[index]?.owner !== giver.id) problems.push(`${giver.id} gives ${plainTileName(tile.index)}, which they don't own`);
      else if (setHasBuildings(state, index)) problems.push(`${giver.id} gives ${plainTileName(tile.index)}, in a set with buildings`);
    }
  }
  return problems;
}

/** What is wrong with the offer or counter-offer a step makes, by `tradeProblems`. */
function ownTradeProblems(state: GameState, step: Step): string[] {
  const { action, playerId } = step;
  if (action.type === "offerTrade") return tradeProblems(state, playerId, action.to, action.give, action.get);
  if (action.type === "counterTrade") {
    const answered = state.offers.find((o) => o.id === action.offerId);
    return answered ? tradeProblems(state, playerId, answered.from, action.give, action.get) : ["no such offer"];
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
  /**
   * Start in trouble, so rare debt cases happen: the first half of the players
   * have no cash, each owes the next player $60 (the last of them $2000, so
   * someone must go bankrupt to a player, while the last player of all owes
   * them $100, a debt that is then struck off), owns two stations or utilities
   * and is in jail on their last try (the forced fine leaves a debt just before a
   * choice); the "collect from every player" card is on top (debts off one's turn).
   */
  broke?: boolean;
  /**
   * Played online: now and then the server takes a player out (they left or
   * didn't play in time), and it often closes auctions (SPEC.md Part 2, C2).
   */
  online?: boolean;
  /** Online, with the server opening votes to kick far more often, and players more often leaving before they vote. */
  kicks?: boolean;
  /**
   * The end in sight (two players): the first has no cash, nothing to raise and
   * owes the second, who has no cash either and owes the bank.
   */
  lastStand?: boolean;
  /**
   * Everyone but the last starts in jail on their last try with $10: the first
   * two each own a station to mortgage, the third owns nothing.
   */
  jailed?: boolean;
  /**
   * Start this many turns before the turn limit, so a game reaches it (the
   * game ends and the richest player wins).
   */
  turnsLeft?: number;
  /**
   * The last this many seats are computer players (`bot`). The people leave
   * now and then (online: the server takes them out), so the game reaches the
   * "only bots left" ending.
   */
  bots?: number;
  /**
   * A full game, which must end with a winner within `turns`. Its players play
   * to win (see `randomAction`), so someone leaves only by running out of money.
   */
  toWin?: boolean;
}

const HOUSE_RULES: Partial<GameSettings> = { holidayPot: true, collectRentInJail: false, doubleRentOnFullSet: false, themeId: "city" };

const BROKE_GAMES = 8;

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
  for (const players of [3, 5, 6]) plans.push({ name: `${players} players · online`, seed, players, turns, online: true });
  // Online, starting with debts to players, so a player who is owed is removed.
  for (let n = 1; n <= 2; n++) {
    plans.push({ name: `6 players · broke · online ${n}`, seed, players: 6, turns: Math.min(turns, 50), broke: true, online: true });
  }
  // Online, with many votes to kick, some of which every other player joins.
  for (let n = 1; n <= 4; n++) plans.push({ name: `6 players · kicks · online ${n}`, seed, players: 6, turns: Math.min(turns, 60), online: true, kicks: true });
  // The rare cases come at the start of these, so several short games rather than one long one.
  for (let n = 1; n <= BROKE_GAMES; n++) {
    plans.push({ name: `6 players · broke ${n}`, seed, players: 6, turns: Math.min(turns, 50), settings: { holidayPot: true }, broke: true });
  }
  for (let n = 1; n <= 3; n++) plans.push({ name: `4 players · jailed ${n}`, seed, players: 4, turns: Math.min(turns, 30), jailed: true });
  // Computer players with people who go out (bankrupt, or taken out online): the game ends when only bots are left.
  for (let n = 1; n <= 3; n++) plans.push({ name: `4 players · 2 bots · online ${n}`, seed, players: 4, turns: Math.min(turns, 120), bots: 2, online: true });
  for (let n = 1; n <= 2; n++) plans.push({ name: `4 players · 2 bots · broke ${n}`, seed, players: 4, turns: Math.min(turns, 120), bots: 2, broke: true, settings: { holidayPot: true } });
  // The only person is broke and owes a bot, with nothing to raise: they must go bankrupt, leaving only bots.
  plans.push({ name: "3 players · 2 bots · last person", seed, players: 3, turns: Math.min(turns, 20), bots: 2, lastStand: true });
  plans.push({ name: "6 players · 4 bots · online", seed, players: 6, turns: Math.min(turns, 120), bots: 4, online: true });
  plans.push({ name: "2 players · last stand", seed, players: 2, turns: Math.min(turns, 20), lastStand: true });
  plans.push({ name: "3 players · colour sets", seed, players: 3, turns, sets: ["brown", "lightBlue", "pink"] });
  // Games that start a few turns before the turn limit, to end on it (with players of different wealth).
  plans.push({ name: "3 players · turn limit", seed, players: 3, turns: 3 * TURN_LIMIT_PER_PLAYER + 5, turnsLeft: 25 });
  plans.push({
    name: "6 players · turn limit · colour sets",
    seed,
    players: 6,
    turns: 6 * TURN_LIMIT_PER_PLAYER + 5,
    turnsLeft: 40,
    settings: HOUSE_RULES,
    sets: ["brown", "lightBlue", "pink", "orange", "darkBlue"],
  });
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

/** Far more turns than a full game needs (the longest of the first 100 took about 5,100). */
const FULL_GAME_TURNS = 10_000;

/**
 * `games` full games, each from an ordinary start to a winner: 2 to 6 players
 * in turn, with the standard rules, the house rules and without auctions.
 */
export function fullGamePlans(seed: string, games: number, turns = FULL_GAME_TURNS): GamePlan[] {
  const rules: { name: string; settings?: Partial<GameSettings> }[] = [
    { name: "" },
    { name: " · house rules", settings: HOUSE_RULES },
    { name: " · no auctions", settings: { auctions: false } },
  ];
  return Array.from({ length: games }, (_, i) => {
    const players = 2 + (i % 5);
    const { name: rule, settings } = rules[i % rules.length]!;
    const name = `full ${i + 1} · ${players} players${rule}`;
    return { name, seed: `${seed}/${name}`, players, turns, settings, toWin: true };
  });
}

/** The plan's game before its first action. */
export function startGame(plan: GamePlan): GameState {
  const players = Array.from({ length: plan.players }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
    color: `#${(i + 1).toString(16).repeat(6)}`,
    ...(i >= plan.players - (plan.bots ?? 0) ? { bot: true as const } : {}),
  }));
  const state = createGame({ players, settings: plan.settings, seed: plan.seed });
  if (plan.broke) {
    const places = BOARD.filter((tile) => tile.type === "station" || tile.type === "utility");
    const poor = state.players.slice(0, Math.ceil(plan.players / 2));
    poor.forEach((player, i) => {
      Object.assign(player, { cash: 0, position: JAIL_INDEX, inJail: true, jailTurns: 2 });
      for (const place of places.slice(2 * i, 2 * i + 2)) {
        state.properties[place.index] = { owner: player.id, buildings: 0, mortgaged: false };
      }
      const amount = i === poor.length - 1 ? 2000 : 60;
      state.debts.push({ from: player.id, to: state.players[(i + 1) % plan.players]!.id, amount, reason: "card" });
    });
    // Part of the starting position, like the poor players above (no money moves in play).
    const last = state.players.at(-1)!;
    Object.assign(last, { cash: 0 });
    state.debts.push({ from: last.id, to: poor.at(-1)!.id, amount: 100, reason: "card" });
    const id = CARDS.chest.findIndex((card) => card.effect.kind === "collectFromEach");
    // The only card left in the deck, so the first Treasure drawn.
    state.decks.chest = [id];
  }
  if (plan.jailed) {
    const stations = BOARD.filter((tile) => tile.type === "station");
    state.players.slice(0, -1).forEach((player, i) => {
      Object.assign(player, { cash: 10, position: JAIL_INDEX, inJail: true, jailTurns: JAIL_TRIES - 1 });
      if (i < 2) state.properties[stations[i]!.index] = { owner: player.id, buildings: 0, mortgaged: false };
    });
  }
  if (plan.lastStand) {
    const [first, second] = state.players;
    for (const player of state.players) Object.assign(player, { cash: 0 });
    state.debts.push({ from: first!.id, to: second!.id, amount: 2000, reason: "card" });
    state.debts.push({ from: second!.id, to: "bank", amount: 50, reason: "card" });
  }
  plan.sets?.forEach((group, i) => {
    const owner = state.players[i]?.id ?? null;
    for (const index of groupTiles(group)) state.properties[index] = { owner, buildings: 0, mortgaged: false };
  });
  if (plan.turnsLeft !== undefined) state.turn.number = TURN_LIMIT_PER_PLAYER * plan.players - plan.turnsLeft;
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
 * type from `availableActions` (only those `wanted`), then, for a tile action,
 * one of its tiles, and for an answer, one of its offers. Null when nothing is
 * allowed.
 *
 * With `toWin` the player plays to win: they build when they can, sell and
 * mortgage only while they owe, buy what they can afford and never give up
 * (bankruptcy only when nothing else is left). Without it, choices are much
 * wilder, which reaches more of the rules but rarely finishes a game fairly.
 */
export function randomAction(
  state: GameState,
  playerId: PlayerId,
  random: () => number,
  wanted: (type: GameActionType) => boolean = () => true,
  toWin = false,
): GameAction | null {
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  let types = availableActions(state, playerId).filter(wanted);
  if (types.length === 0) return null;
  if (toWin && owedBy(state, playerId) === 0) {
    const sensible = types.filter((t) => t !== "sellBuilding" && t !== "mortgage" && t !== "decline" && t !== "declareBankruptcy");
    if (sensible.length > 0) types = sensible.includes("build") ? ["build"] : sensible;
  }
  // Offers and counter-offers are rarer than other choices, or trades would swamp the games.
  // A player raising money tries trading far more often than usual.
  const raising = state.players[state.currentPlayerIndex]?.id === playerId && mustRaise(state);
  // Bankruptcy is taken when nothing else moves the game on, and now and then by choice.
  const others = types.filter((t) => t !== "declareBankruptcy" && !isTradeActionType(t));
  const choosing = state.turn.stage.type === "awaitingBuyDecision" || state.turn.stage.type === "awaitingTaxChoice";
  const housed = Object.values(state.properties).some((p) => p.owner === playerId && p.buildings > 0);
  const quit = toWin ? 0 : choosing ? QUIT_AT_CHOICE_CHANCE : housed ? QUIT_WITH_HOUSES_CHANCE : QUIT_CHANCE;
  if (others.length > 0 && random() >= quit) {
    types = types.filter((t) => t !== "declareBankruptcy");
  }
  if (types.length > 1 && types.includes("offerTrade") && !raising && random() >= TRADE_CHANCE) types = types.filter((t) => t !== "offerTrade");
  if (types.length > 1 && types.includes("counterTrade") && random() >= 0.3) types = types.filter((t) => t !== "counterTrade");
  const type = pick(types);
  if (type === "offerTrade") {
    const partners = state.players.filter((p) => p.id !== playerId && !p.bankrupt);
    // Now and then the offer is to oneself: the engine must refuse it.
    const to = random() < 0.03 ? state.players.find((p) => p.id === playerId)! : pick(partners);
    return { type, to: to.id, ...randomOffer(state, playerId, to.id, random) };
  }
  if (isOfferActionType(type)) {
    const offerId = pick(actionOffers(state, playerId, type));
    if (type !== "counterTrade") return { type, offerId };
    const from = state.offers.find((o) => o.id === offerId)!.from;
    return { type, offerId, ...randomOffer(state, playerId, from, random) };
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
 * Online, the server's own move now and then instead of a player's: taking a
 * player out (they left, or didn't play in time), more often in the rarer
 * moments (someone holds the highest bid, or is owed money), and closing a
 * running auction (its countdown ran out).
 */
function serverStep(state: GameState, random: () => number, kicks: boolean, peopleLeave = false): Step | null {
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  if (state.status !== "playing") return null;
  const stage = state.turn.stage;
  const bidder = stage.type === "auction" ? stage.highBidderId : null;
  const owed = state.debts.flatMap((d) => (d.to === "bank" || d.to === "pot" ? [] : [d.to]));
  const rare = bidder ? [bidder] : owed;
  // Games with bots: now and then a person (not a bot) leaves, so the game reaches "only bots left".
  const people = state.players.filter((p) => !p.bankrupt && !p.bot).map((p) => p.id);
  if (peopleLeave && people.length > 0 && random() < PERSON_LEAVES_CHANCE) {
    return { playerId: SERVER_ID, action: { type: "removePlayer", playerId: pick(people), reason: pick(REMOVAL_REASONS.filter((r) => r !== "kicked")) } };
  }
  if (random() < (rare.length > 0 ? RARE_REMOVE_CHANCE : REMOVE_CHANCE)) {
    const inGame = state.players.filter((p) => !p.bankrupt).map((p) => p.id);
    const playerId = rare.length > 0 && random() < 0.7 ? pick(rare) : pick(inGame);
    return { playerId: SERVER_ID, action: { type: "removePlayer", playerId, reason: pick(REMOVAL_REASONS.filter((r) => r !== "kicked")) } };
  }
  if (stage.type === "auction" && random() < SERVER_CLOSES_CHANCE) return { playerId: SERVER_ID, action: { type: "closeAuction" } };
  if (stage.type !== "auction") {
    const kick = openKickVote(state);
    const current = state.players[state.currentPlayerIndex]!;
    if (!kick && random() < (kicks ? OFTEN_OPEN_KICK_CHANCE : OPEN_KICK_CHANCE)) return { playerId: SERVER_ID, action: { type: "openKick", playerId: current.id } };
    // Rarely, the one player who hasn't voted yet leaves: the vote is then unanimous.
    if (kick && kick.votes.length > 0 && random() < (kicks ? 0.5 : LEAVES_BEFORE_VOTING_CHANCE)) {
      const waiting = kickVoters(state, kick.playerId).filter((p) => !kick.votes.includes(p.id));
      if (waiting.length === 1) return { playerId: SERVER_ID, action: { type: "removePlayer", playerId: waiting[0]!.id, reason: "left" } };
    }
    // In the games made for kicks, someone who has voted also leaves now and then: their vote must stop counting.
    if (kicks && kick && kick.votes.length > 0 && random() < 0.1) {
      return { playerId: SERVER_ID, action: { type: "removePlayer", playerId: pick(kick.votes), reason: "left" } };
    }
    if (kick && random() < (kicks ? 0.85 : VOTE_KICK_CHANCE)) {
      const voters = kickVoters(state, kick.playerId).filter((p) => !kick.votes.includes(p.id));
      if (voters.length > 0) return { playerId: pick(voters).id, action: { type: "voteKick" } };
    }
  }
  return null;
}

/**
 * Who acts next, with what. Usually the turn moves on: the current player acts,
 * or in an auction any player still in the game. While offers wait, now and
 * then one of their two players answers or withdraws instead. Null when the
 * turn can't move on.
 */
export function randomStep(state: GameState, random: () => number, toWin = false, online = false, kicks = false, peopleLeave = false): Step | null {
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  const server = online ? serverStep(state, random, kicks, peopleLeave) : null;
  if (server) return server;

  const debtorsOffer = mustRaise(state)
    ? state.offers.find((o) => o.from === state.players[state.currentPlayerIndex]!.id)
    : undefined;
  // An offer from a player raising money is answered much sooner, before they raise it another way.
  if (state.offers.length > 0 && random() < (debtorsOffer ? 0.5 : ANSWER_CHANCE)) {
    const offer = debtorsOffer ?? pick(state.offers);
    // The player answering acts far more often than the one who made the offer (who can only cancel).
    const playerId = random() < 0.85 ? offer.to : offer.from;
    const action = randomAction(state, playerId, random, isOfferActionType, toWin);
    if (action) return { playerId, action };
  }
  const current = state.players[state.currentPlayerIndex]!;
  const candidates = state.turn.stage.type === "auction" ? state.players.filter((p) => !p.bankrupt) : [current];
  const onTurn = (type: GameActionType) => !isOfferActionType(type);
  const actors = candidates.filter((p) => availableActions(state, p.id).some(onTurn));
  if (actors.length === 0) return null;
  const actor = pick(actors);
  const action = randomAction(state, actor.id, random, onTurn, toWin);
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
  // Each player's first round counts the starting money as earned.
  const income = new Map(state.players.map((p) => [p.id, state.settings.startingCash]));
  const run: GameRun = { plan, state, steps: [], seen: new Map(), problems: [] };
  let refusedInARow = 0;
  const fail = (step: Step | null, message: string) =>
    run.problems.push({ actionNumber: run.steps.length, turn: state.turn.number, step, message });

  const startProblems = checkState(state);
  if (startProblems.length > 0) {
    fail(null, `The starting state is wrong: ${startProblems.join("; ")}`);
    return run;
  }

  while (state.turn.number <= plan.turns && state.status === "playing") {
    const step = randomStep(state, () => nextRandom(choices), plan.toWin, plan.online, plan.kicks, (plan.bots ?? 0) > 0);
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

    // Of the history, its length and last point are enough here: `checkHistory` compares the rest.
    const asText = (s: GameState) => JSON.stringify({ ...s, history: [s.history.length, s.history.at(-1)] });
    const snapshot = asText(state);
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
    for (const event of result.events) {
      if (event.type === "payment" && income.has(event.to) && !NOT_INCOME.has(event.reason)) {
        income.set(event.to, income.get(event.to)! + event.amount);
      }
    }
    // A turn that passes (or a player leaving the game) starts a new round of income for whoever had it.
    if (action.type === "declareBankruptcy" || result.events.some((e) => e.type === "turnStarted")) {
      income.set(state.players[state.currentPlayerIndex]!.id, 0);
    }
    // A player removed by the server starts from nothing too: they are out of the game.
    for (const e of result.events) if (e.type === "playerRemoved") income.set(e.playerId, 0);
    const incomeProblems = result.state.players
      .filter((p) => p.incomeThisRound !== income.get(p.id))
      .map((p) => `${p.id}'s income this round is $${p.incomeThisRound}, the payments say $${income.get(p.id)}`);
    const problems = [
      ...(asText(state) !== snapshot ? ["applyAction changed the state it was given"] : []),
      ...incomeProblems,
      ...checkStep(state, step, result.state, result.events),
      ...(extraCheck?.(state, step, result.state, result.events) ?? []),
    ];
    for (const event of result.events) {
      for (const key of featuresOf(event)) run.seen.set(key, (run.seen.get(key) ?? 0) + 1);
    }
    for (const key of stepFeatures(state, step, result.state, result.events)) run.seen.set(key, (run.seen.get(key) ?? 0) + 1);

    state = result.state;
    run.state = state;
    if (problems.length > 0) {
      for (const message of problems) fail(step, message);
      break;
    }
  }
  if (plan.toWin && run.problems.length === 0 && state.status === "playing") {
    fail(null, `No winner after ${plan.turns} turns`);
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
function stepFeatures(before: GameState, step: Step, after: GameState, events: GameEvent[]): string[] {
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
    const current = before.players[before.currentPlayerIndex]!.id;
    if (current !== accepted.from && current !== accepted.to) keys.push("tradeAccepted:otherTurn");
    const waiting = before.turn.stage.type;
    if (waiting === "awaitingBuyDecision" || waiting === "awaitingTaxChoice") keys.push("tradeAccepted:midMove");
  }
  for (const event of events) {
    if (event.type === "tradeCancelled") keys.push(`tradeCancelled:${event.reason ? "automatic" : "withdrawn"}`);
  }
  const turnPlayer = before.players[before.currentPlayerIndex]!.id;
  if (events.some((e) => e.type === "debtOwed" && e.from !== turnPlayer)) keys.push("debt:offTurn");
  if (mustRaise(before)) keys.push("debt:blocksTurn");
  if (step.playerId === SERVER_ID && step.action.type === "closeAuction") keys.push("closeAuction:byServer");
  if (before.kick && before.kick.votes.length > 0 && events.some((e) => e.type === "kickClosed")) keys.push("kick:closedByMove");
  if (events.some((e) => e.type === "playerRemoved" && e.reason === "kicked") && step.action.type === "removePlayer") keys.push("kick:settledByLeaving");
  for (const event of events) {
    if (event.type !== "playerRemoved") continue;
    const auction = before.turn.stage.type === "auction" ? before.turn.stage : null;
    keys.push(turnPlayer === event.playerId ? "playerRemoved:onTurn" : "playerRemoved:offTurn");
    if (event.reason === "kicked") keys.push("playerRemoved:kicked");
    if (auction?.highBidderId === event.playerId) keys.push("playerRemoved:highBidder");
    if (auction && turnPlayer === event.playerId) keys.push("playerRemoved:ownAuction");
    if (before.debts.some((d) => d.to === event.playerId)) keys.push("playerRemoved:wasOwed");
    if (events.some((e) => e.type === "gameOver")) {
      keys.push("gameOver:afterRemoval");
      if (before.players.length > 2) keys.push("gameOver:manyPlayers");
    }
  }
  if (events.some((e) => e.type === "onlyBotsLeft")) {
    keys.push(events.some((e) => e.type === "wentBankrupt") ? "onlyBotsLeft:afterBankruptcy" : "onlyBotsLeft:afterRemoval");
  }
  for (const event of events) {
    if (event.type !== "wentBankrupt") continue;
    keys.push(event.creditorId ? "wentBankrupt:toPlayer" : "wentBankrupt:toBank");
    if (owedBy(before, event.playerId) === 0) keys.push("wentBankrupt:withoutDebt");
    if (before.debts.some((d) => d.to === event.playerId)) keys.push("wentBankrupt:wasOwed");
    if (event.creditorId && event.tiles.some((i) => before.properties[i]?.mortgaged)) keys.push("wentBankrupt:mortgaged");
    if (event.tiles.some((i) => (before.properties[i]?.buildings ?? 0) > 0)) keys.push("wentBankrupt:buildings");
    if ((before.players.find((p) => p.id === event.playerId)?.jailCards.length ?? 0) > 0) keys.push("wentBankrupt:jailCard");
    const was = before.turn.stage.type;
    if (was === "awaitingBuyDecision" || was === "awaitingTaxChoice") keys.push("wentBankrupt:atChoice");
    const over = events.find((e) => e.type === "gameOver");
    if (over) {
      keys.push(event.creditorId === over.winnerId ? "gameOver:wasOwed" : "gameOver:toBank");
      if (owedBy(before, over.winnerId) > 0) keys.push("gameOver:winnerOwes");
      if (before.players.length > 2) keys.push("gameOver:manyPlayers");
    }
  }
  const paysDebt = events.some((e) => e.type === "payment" && e.debt);
  const passedOn = events.some(
    (e, i) => e.type === "payment" && e.debt && events.slice(0, i).some((p) => p.type === "payment" && p.debt && p.to === e.from),
  );
  if (passedOn) keys.push("debt:chain");
  const onTurn = before.players[before.currentPlayerIndex]!;
  if (events.some((e) => e.type === "stayedInJail" && e.failedRolls === JAIL_TRIES)) keys.push("jail:waitsForFine");
  if (onTurn.jailTurns === JAIL_TRIES) {
    if (events.some((e) => e.type === "leftJail")) keys.push("jail:freedByRaising");
    if (step.action.type === "declareBankruptcy") keys.push("jail:bankruptWaiting");
  }
  if (paysDebt && step.action.type === "mortgage") keys.push("debt:raisedByMortgage");
  if (paysDebt && step.action.type === "sellBuilding") keys.push("debt:raisedBySale");
  if (paysDebt && step.action.type === "acceptTrade") keys.push("debt:raisedByTrade");
  // Paid off: everything a player owed before was paid by this action, with nothing new owed.
  const paidOff = (id: string) =>
    events.reduce((sum, e) => (e.type === "payment" && e.debt && e.from === id ? sum + e.amount : sum), 0) === owedBy(before, id) &&
    !events.some((e) => e.type === "debtOwed" && e.from === id);
  if (before.debts.some((d) => paidOff(d.from))) keys.push("debt:paidOff");
  for (const deck of CARD_DECKS) {
    if (before.decks[deck].length > 0 || !events.some((e) => e.type === "drewCard" && e.deck === deck)) continue;
    keys.push("deck:newRound");
    if (before.players.some((p) => p.jailCards.includes(deck))) keys.push("deck:newRoundJailCardHeld");
  }
  if (before.offers.length >= 2) keys.push("trade:severalWaiting");
  if (before.offers.length > 0 && step.action.type === "endTurn") keys.push("trade:waitingAtTurnEnd");
  if (before.offers.length > 0 && before.turn.stage.type === "auction") keys.push("trade:waitingInAuction");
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
    if (event.type === "payment" && !event.debt && event.reason === "rent" && event.tileIndex !== undefined) {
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

/** The turn the game ends on if nobody has won by then. */
function turnLimitOf(state: GameState): number {
  return TURN_LIMIT_PER_PLAYER * state.players.length;
}

/**
 * What a player is worth, written out again here: cash, tiles at their price
 * (half if mortgaged), buildings at cost, less what is owed.
 */
function wealthOf(state: GameState, playerId: PlayerId): number {
  let wealth = state.players.find((p) => p.id === playerId)!.cash - owedBy(state, playerId);
  for (const tile of BOARD) {
    const property = state.properties[tile.index];
    if (!isOwnable(tile) || property?.owner !== playerId) continue;
    wealth += property.mortgaged ? Math.floor(tile.price / 2) : tile.price;
    if (tile.type === "property") wealth += tile.houseCost * property.buildings;
  }
  return wealth;
}

/** The players still in the game, richest first (then more cash, then earlier in turn order). */
function wealthRanking(state: GameState): GameState["players"] {
  return state.players
    .filter((p) => !p.bankrupt)
    .map((player, seat) => ({ player, seat }))
    .sort((a, b) => wealthOf(state, b.player.id) - wealthOf(state, a.player.id) || b.player.cash - a.player.cash || a.seat - b.seat)
    .map((entry) => entry.player);
}

/** Only computer players would be left once `leavers` are out (and at least two: one alone has won). */
function onlyBotsRemain(before: GameState, leavers: PlayerId[]): boolean {
  const left = before.players.filter((p) => !p.bankrupt && !leavers.includes(p.id));
  return left.length >= 2 && left.every((p) => p.bot);
}

/** The turn limit ends the game on its last turn, and only then. */
function checkTurnLimit(before: GameState, after: GameState, events: GameEvent[]): string[] {
  const problems: string[] = [];
  const limit = turnLimitOf(before);
  if (events.some((e) => e.type === "turnLimitReached") && before.turn.number !== limit) {
    problems.push(`The turn limit ended the game on turn ${before.turn.number}, not ${limit}`);
  }
  if (before.status === "playing" && before.turn.number >= limit && after.status === "playing" && after.turn.number > before.turn.number) {
    problems.push(`The turn passed on after the turn limit (turn ${before.turn.number})`);
  }
  return problems;
}

/** Everything wrong with one action's result. */
export function checkStep(before: GameState, step: Step, after: GameState, events: GameEvent[]): string[] {
  return [
    // Older points of the history were checked when they were new.
    ...checkPlainData({ ...after, history: after.history.slice(-1) }),
    ...checkMoney(before, after, events),
    ...checkDebtList(before, after, events),
    ...checkHistory(before, after, events),
    ...checkState(after),
    ...checkEvents(before, step, after, events),
    ...checkTurnLimit(before, after, events),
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

  const current = state.players[state.currentPlayerIndex];
  if (!current || current.bankrupt) problems.push("The current player is missing or bankrupt");
  // Owing while a choice waits can't happen: a roll is refused to a debtor, and nothing charges before a choice.
  const choosing = state.turn.stage.type === "awaitingBuyDecision" || state.turn.stage.type === "awaitingTaxChoice";
  if (choosing && current && owedBy(state, current.id) > 0) problems.push(`${current.id} owes while the game waits for ${state.turn.stage.type}`);

  const inGame = state.players.filter((p) => !p.bankrupt);
  if (state.status === "playing") {
    if (inGame.length < 2) problems.push(`The game goes on with ${inGame.length} player left`);
    if (inGame.length > 0 && inGame.every((p) => p.bot)) problems.push("The game goes on with only bots left");
    if (state.winnerId !== null) problems.push(`There is a winner, ${state.winnerId}, in a game still playing`);
  } else {
    // Over because one player is left, or at the turn limit with the richest of those still in.
    const lastLeft = inGame.length === 1 && state.winnerId === inGame[0]!.id;
    const atLimit = inGame.length > 1 && state.turn.number === turnLimitOf(state) && state.winnerId === wealthRanking(state)[0]?.id;
    // Or only bots are left, and the richest of them won.
    const onlyBots = inGame.length > 1 && inGame.every((p) => p.bot) && state.winnerId === wealthRanking(state)[0]?.id;
    if (!(lastLeft || atLimit || onlyBots) || current?.id !== state.winnerId) {
      problems.push(`Finished with ${inGame.map((p) => p.id)} in, winner ${state.winnerId}, current ${current?.id}, turn ${state.turn.number}`);
    }
    if (state.offers.length > 0 || state.turn.stage.type !== "awaitingEndTurn" || state.turn.rollAgain) {
      problems.push(`A finished game still waits: ${state.offers.length} offers, ${JSON.stringify(state.turn)}`);
    }
  }
  const out = state.players.filter((p) => p.bankrupt).map((p) => p.id);
  if (JSON.stringify([...state.outOrder].sort()) !== JSON.stringify(out.sort())) {
    problems.push(`outOrder is ${state.outOrder}, the bankrupt players are ${out}`);
  }
  for (const [i, point] of state.history.entries()) {
    const sum = point.chances.reduce((total, n) => total + n, 0);
    if (point.chances.length !== state.players.length || point.chances.some((n) => n < 0 || n > 1) || Math.abs(sum - 1) > 1e-9) {
      problems.push(`History point ${i} is ${point.chances}`);
    }
    const earlier = state.history[i - 1]?.turn ?? 0;
    if (point.turn < earlier || point.turn > state.turn.number) problems.push(`History point ${i} is for turn ${point.turn}`);
  }

  if (state.kick) {
    const { kick } = state;
    const open = kick.playerId === current?.id && kick.turn === state.turn.number;
    // A vote left over from an earlier turn is allowed only if it will be forgotten at once (it never is: every action settles it).
    if (!open) problems.push(`A kick vote on ${kick.playerId} from turn ${kick.turn} remains, at turn ${state.turn.number} with ${current?.id}`);
    if (new Set(kick.votes).size !== kick.votes.length) problems.push(`The kick vote has repeated votes: ${kick.votes}`);
    for (const id of kick.votes) {
      if (id === kick.playerId || state.players.find((p) => p.id === id)?.bankrupt !== false) problems.push(`${id} has a vote in the kick on ${kick.playerId}`);
    }
    if (state.status !== "playing") problems.push("A kick vote remains in a finished game");
  }

  for (const p of state.players) {
    if (!Number.isInteger(p.position) || p.position < 0 || p.position >= BOARD_SIZE) {
      problems.push(`${p.id} is on tile ${p.position}`);
    }
    if (!Number.isInteger(p.cash) || p.cash < 0) problems.push(`${p.id} has $${p.cash}`);
    if (p.cash !== 0 && owedBy(state, p.id) > 0) problems.push(`${p.id} holds $${p.cash} while owing $${owedBy(state, p.id)}`);
    if (p.inJail && p.position !== JAIL_INDEX) problems.push(`${p.id} is in jail but not on the Jail tile`);
    // A third failed roll shows only while its fine is still owed, on that player's turn.
    const waitingToPay = p === current && owedBy(state, p.id) > 0 && state.turn.stage.type === "awaitingEndTurn";
    if (p.jailTurns < 0 || p.jailTurns > (waitingToPay ? JAIL_TRIES : JAIL_TRIES - 1) || (!p.inJail && p.jailTurns !== 0)) {
      problems.push(`${p.id} has ${p.jailTurns} jail turns (in jail: ${p.inJail})`);
    }
    // On holiday from landing on it until the skipped turn: nothing moves them in between.
    if (p.onHoliday && (p.position !== HOLIDAY_INDEX || p.inJail)) {
      problems.push(`${p.id} is on holiday on tile ${p.position} (in jail: ${p.inJail})`);
    }
  }

  // A deck holds the cards not yet drawn this round, lowest first; a held jail card is never among them.
  for (const deck of CARD_DECKS) {
    const held = state.players.flatMap((p) => p.jailCards).filter((d) => d === deck).length;
    const pile = state.decks[deck];
    if (held > 1) problems.push(`${held} players hold the ${deck} jail card`);
    if (pile.some((id, i) => !Number.isInteger(id) || id < 0 || id >= CARDS[deck].length || (i > 0 && id <= pile[i - 1]!))) {
      problems.push(`The ${deck} deck isn't a list of different card ids, lowest first: ${JSON.stringify(pile)}`);
    }
    if (held > 0 && pile.includes(JAIL_CARD_ID[deck])) problems.push(`A held jail card is still in the ${deck} deck`);
  }

  for (const p of state.players) {
    if (p.removed !== null && !p.bankrupt) problems.push(`${p.id} was removed (${p.removed}) but is still in the game`);
  }
  for (const p of state.players.filter((player) => player.bankrupt)) {
    if (p.cash !== 0 || p.jailCards.length > 0 || p.inJail || p.onHoliday) problems.push(`Bankrupt ${p.id} still has ${JSON.stringify(p)}`);
    if (Object.values(state.properties).some((property) => property.owner === p.id)) problems.push(`Bankrupt ${p.id} still owns tiles`);
    if (state.debts.some((d) => d.from === p.id || d.to === p.id)) problems.push(`Bankrupt ${p.id} is still in a debt`);
  }

  for (const debt of state.debts) {
    if (!ids.has(debt.from)) problems.push(`A debt of unknown ${debt.from}`);
    if (debt.to === debt.from || !(ids.has(debt.to) || debt.to === "bank" || debt.to === "pot")) problems.push(`${debt.from} owes ${debt.to}`);
    if (!Number.isInteger(debt.amount) || debt.amount <= 0) problems.push(`A debt of ${debt.amount}`);
  }

  if (state.holidayPot < 0) problems.push(`The pot is $${state.holidayPot}`);
  if (!state.settings.holidayPot && state.holidayPot !== 0) problems.push("Money in the pot with the pot off");
  if (!isThemeId(state.settings.themeId)) problems.push(`Unknown theme ${String(state.settings.themeId)}`);

  for (const tile of BOARD) {
    const property = state.properties[tile.index];
    if (!isOwnable(tile)) {
      if (property) problems.push(`${plainTileName(tile.index)} can't be owned but has an entry`);
      continue;
    }
    if (!property) {
      problems.push(`${plainTileName(tile.index)} has no entry`);
      continue;
    }
    if (property.owner !== null && !ids.has(property.owner)) problems.push(`${plainTileName(tile.index)} is owned by a stranger`);
    if (property.owner === null && (property.buildings > 0 || property.mortgaged)) {
      problems.push(`${plainTileName(tile.index)} has no owner but has buildings or a mortgage`);
    }
    if (!Number.isInteger(property.buildings) || property.buildings < 0 || property.buildings > HOTEL) {
      problems.push(`${plainTileName(tile.index)} has ${property.buildings} buildings`);
    }
    if (property.buildings > 0) {
      if (tile.type !== "property") {
        problems.push(`${plainTileName(tile.index)} has buildings but isn't a colour property`);
        continue;
      }
      const set = groupTiles(tile.group).map((i) => state.properties[i]!);
      if (set.some((p) => p.owner !== property.owner)) problems.push(`${plainTileName(tile.index)} has buildings without its whole set`);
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
  // An auction only follows a declined tile, which a player on holiday can't reach.
  if (current?.onHoliday && stage.type !== "awaitingEndTurn") {
    problems.push(`${current.id} is on holiday but the game waits for ${stage.type}`);
  }
  // Waiting offers: ids in the order sent and never reused, and every one still possible.
  state.offers.forEach((offer, i) => {
    const previous = state.offers[i - 1]?.id ?? 0;
    if (!Number.isInteger(offer.id) || offer.id <= previous || offer.id >= state.nextOfferId) {
      problems.push(`Offer ids ${state.offers.map((o) => o.id)} with ${state.nextOfferId} next`);
    }
    for (const problem of tradeProblems(state, offer.from, offer.to, offer.give, offer.get)) {
      problems.push(`Waiting offer ${offer.id} is not possible: ${problem}`);
    }
  });
  if (stage.type === "awaitingTaxChoice") {
    const tile = BOARD[stage.tileIndex];
    if (tile?.type !== "tax" || tile.percent === undefined || current?.position !== tile.index) {
      problems.push(`Waiting for a tax choice on ${plainTileName(stage.tileIndex)} with ${current?.id} on tile ${current?.position}`);
    }
  }
  if (stage.type === "auction") {
    const tile = BOARD[stage.tileIndex];
    const leader = state.players.find((p) => p.id === stage.highBidderId);
    if (!tile || !isOwnable(tile) || state.properties[tile.index]?.owner !== null) {
      problems.push(`Auctioning ${plainTileName(stage.tileIndex)}, which isn't for sale`);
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
      problems.push(`Offering ${plainTileName(stage.tileIndex)}, which isn't for sale`);
    } else if (current && current.position !== tile.index) {
      problems.push(`Offering ${plainTileName(tile.index)} to ${current.id}, who is on tile ${current.position}`);
    }
  }
  return problems;
}

/** Each event must match the change it describes. */
/**
 * Each card drawn was one not yet drawn this round (with a new round, once
 * all were drawn, of every card but a held jail card), and the decks change
 * only by the cards drawn: a used or cancelled jail card stays out until the
 * deck's next round.
 */
function checkDraws(before: GameState, after: GameState, events: GameEvent[]): string[] {
  const problems: string[] = [];
  const piles = clonePlain(before.decks);
  const holders = new Map(CARD_DECKS.map((deck) => [deck, before.players.some((p) => p.jailCards.includes(deck))]));
  for (const event of events) {
    if (event.type !== "drewCard") continue;
    const { deck, cardId } = event;
    if (piles[deck].length === 0) {
      piles[deck] = CARDS[deck].map((_, id) => id).filter((id) => !(holders.get(deck) && id === JAIL_CARD_ID[deck]));
    }
    if (!piles[deck].includes(cardId)) {
      problems.push(`Drew ${deck} card ${cardId}, which isn't among the cards left: ${JSON.stringify(piles[deck])}`);
    }
    piles[deck] = piles[deck].filter((id) => id !== cardId);
    if (cardId === JAIL_CARD_ID[deck]) holders.set(deck, true);
  }
  for (const deck of CARD_DECKS) {
    if (JSON.stringify(after.decks[deck]) !== JSON.stringify(piles[deck])) {
      problems.push(`The ${deck} deck is ${JSON.stringify(after.decks[deck])}, expected ${JSON.stringify(piles[deck])} after the cards drawn`);
    }
  }
  return problems;
}

function checkEvents(before: GameState, step: Step, after: GameState, events: GameEvent[]): string[] {
  const problems: string[] = [];
  const ids = new Set(after.players.map((p) => p.id));

  if (SPENDING.has(step.action.type) && events.some((e) => e.type === "debtOwed" && e.from === step.playerId)) {
    problems.push(`${step.playerId} chose ${step.action.type} and was left owing`);
  }
  const turnPlayer = before.players[before.currentPlayerIndex]!.id;
  if (mustRaise(before) && step.playerId === turnPlayer && PLAYS_ON.has(step.action.type)) {
    problems.push(`${step.playerId} did ${step.action.type} while having to raise $${owedBy(before, turnPlayer)}`);
  }
  // Raising money is for before the roll and after the move.
  const waitingFor = before.turn.stage.type;
  const raising = step.action.type === "mortgage" || step.action.type === "sellBuilding" || step.action.type === "offerTrade";
  const quietStage = waitingFor === "awaitingRoll" || waitingFor === "awaitingEndTurn";
  if (raising && !quietStage) {
    problems.push(`${step.action.type} while the game waits for ${waitingFor}`);
  }

  problems.push(...checkDraws(before, after, events));

  const charged = charges(events);
  for (const charge of charged) {
    // Taxes: Income Tax only once the player chose how, at the amount chosen.
    if (charge.reason === "tax") {
      const tile = charge.tileIndex === undefined ? undefined : BOARD[charge.tileIndex];
      const payer = before.players.find((p) => p.id === charge.from);
      let expected: number | undefined;
      if (tile?.index === LUXURY_TAX_INDEX) expected = LUXURY_TAX;
      else if (tile?.index === INCOME_TAX_INDEX && step.action.type === "payTaxFlat") expected = INCOME_TAX.flat;
      else if (tile?.index === INCOME_TAX_INDEX && step.action.type === "payTaxPercent") {
        expected = INCOME_TAX.percent(payer?.incomeThisRound ?? 0);
      }
      if (charge.amount !== expected) {
        problems.push(`Tax on ${tile ? plainTileName(tile.index) : "no tile"} was $${charge.amount} after ${step.action.type}, expected $${expected}`);
      }
    }
    // Rent is the engine's own quote: landing changes no buildings, owners or jail stays of owners.
    if (charge.reason === "rent" && charge.tileIndex !== undefined) {
      const tile = BOARD[charge.tileIndex];
      const quote = tile && isOwnable(tile) ? rentQuote(after, tile) : null;
      if (!quote || quote.amount !== charge.amount) {
        problems.push(`Rent on ${plainTileName(charge.tileIndex)} was $${charge.amount}, the quote says $${quote?.amount}`);
      }
      if (after.properties[charge.tileIndex]?.owner !== charge.to) problems.push(`Rent on ${plainTileName(charge.tileIndex)} paid to non-owner`);
    }
    if (charge.reason === "jailFine" && charge.amount !== FINE) problems.push(`A jail fine of $${charge.amount}`);
  }

  // Choosing how to pay Income Tax pays it (nothing on 10% of $0 or less).
  if (step.action.type === "payTaxFlat" || step.action.type === "payTaxPercent") {
    const earned = before.players.find((p) => p.id === step.playerId)?.incomeThisRound ?? 0;
    const owed = step.action.type === "payTaxFlat" ? INCOME_TAX.flat : INCOME_TAX.percent(earned);
    const paid = charges(events).filter((c) => c.reason === "tax" && c.from === step.playerId).length;
    if (paid !== (owed > 0 ? 1 : 0)) problems.push(`${step.action.type} on $${earned} income made ${paid} tax payments`);
  }

  problems.push(...checkOfferList(before, after, events));
  // Jail: leaving by paying, a card or the third roll moves nobody and passes the turn.
  const out = events.find((e) => e.type === "leftJail" && e.how !== "rolledDoubles");
  if (out?.type === "leftJail") {
    const at = before.currentPlayerIndex;
    const left = after.players.find((p) => p.id === out.playerId)!;
    if (out.playerId !== before.players[at]!.id || left.inJail || left.position !== JAIL_INDEX) {
      problems.push(`${out.playerId} left jail (${out.how}) but is ${JSON.stringify(left)}`);
    }
    if (events.some((e) => e.type === "moved" || e.type === "bought" || e.type === "drewCard")) {
      problems.push(`${out.playerId} moved after leaving jail (${out.how})`);
    }
    // On the last turn the game ends instead (checked with the turn limit).
    const lastTurn = events.some((e) => e.type === "turnLimitReached");
    if (!lastTurn && (!events.some((e) => e.type === "turnStarted") || after.turn.number !== before.turn.number + 1)) {
      problems.push(`The turn didn't pass when ${out.playerId} left jail (${out.how})`);
    }
    if (out.how === "paidFine" && step.action.type !== "payJailFine") problems.push(`paidFine from ${step.action.type}`);
    if (out.how === "usedCard" && step.action.type !== "useJailCard") problems.push(`usedCard from ${step.action.type}`);
    if (out.how === "thirdFailedRoll") {
      const was = before.players[at]!;
      const onTheRoll = step.action.type === "roll" && was.jailTurns === JAIL_TRIES - 1;
      if (!onTheRoll && was.jailTurns !== JAIL_TRIES) problems.push(`Out after ${was.jailTurns} failed rolls`);
      if (owedBy(after, out.playerId) > 0) problems.push(`${out.playerId} left jail still owing the fine`);
    }
  }
  const passes: readonly string[] = ["endTurn", "declareBankruptcy", "removePlayer", "voteKick"];
  if (events.some((e) => e.type === "turnStarted") && !out && !passes.includes(step.action.type)) {
    problems.push(`The turn passed on ${step.action.type}`);
  }
  // Trading, on whoever's turn, never touches the turn itself (unless it pays a jail fine).
  if (isTradeActionType(step.action.type) && !out) {
    if (JSON.stringify(before.turn) !== JSON.stringify(after.turn) || before.currentPlayerIndex !== after.currentPlayerIndex) {
      problems.push(`${step.action.type} changed the turn to ${JSON.stringify(after.turn)}`);
    }
  }
  const movedNothing = () =>
    JSON.stringify(before.players) === JSON.stringify(after.players) &&
    JSON.stringify(before.properties) === JSON.stringify(after.properties);
  /** The step is this action on this offer by this player. */
  const answered = (type: GameActionType, playerId: PlayerId, offerId: number) =>
    step.action.type === type && step.playerId === playerId && "offerId" in step.action && step.action.offerId === offerId;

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
        problems.push(`${step.playerId}: ${event.type} on ${plainTileName(event.tileIndex)}, owned by ${owner}`);
      }
      const actionFor = { built: "build", soldBuilding: "sellBuilding", mortgaged: "mortgage", unmortgaged: "unmortgage" };
      if (step.action.type !== actionFor[event.type] || !("tileIndex" in step.action) || step.action.tileIndex !== event.tileIndex) {
        problems.push(`${event.type} on ${plainTileName(event.tileIndex)} came from ${JSON.stringify(step.action)}`);
      }
    }

    switch (event.type) {
      case "wentBankrupt": {
        const index = before.players.findIndex((p) => p.id === event.playerId);
        const was = before.players[index]!;
        const now = after.players[index]!;
        if (step.action.type !== "declareBankruptcy" || step.playerId !== event.playerId || index !== before.currentPlayerIndex) {
          problems.push(`${event.playerId} went bankrupt from ${JSON.stringify(step)}`);
        }
        if (!mayGoBankrupt(before, event.playerId)) problems.push(`${event.playerId} went bankrupt when not allowed to`);
        if (event.creditorId !== creditorOf(before, event.playerId)) {
          problems.push(`${event.playerId}'s property went to ${event.creditorId}, not ${creditorOf(before, event.playerId)}`);
        }
        const owned = Object.keys(before.properties)
          .map(Number)
          .filter((i) => before.properties[i]!.owner === event.playerId)
          .sort((a, b) => a - b);
        if (JSON.stringify(event.tiles) !== JSON.stringify(owned)) {
          problems.push(`${event.playerId} left tiles ${event.tiles}, but owned ${owned}`);
        }
        for (const [key, property] of Object.entries(after.properties)) {
          const old = before.properties[Number(key)]!;
          const want = !owned.includes(Number(key))
            ? old
            : { owner: event.creditorId, buildings: 0, mortgaged: event.creditorId !== null && old.mortgaged };
          if (property.owner !== want.owner || property.buildings !== want.buildings || property.mortgaged !== want.mortgaged) {
            problems.push(`After ${event.playerId}'s bankruptcy ${plainTileName(Number(key))} is ${JSON.stringify(property)}`);
          }
        }
        if (!now.bankrupt) problems.push(`${event.playerId} went bankrupt but is still in the game`);
        const wantCash = was.cash > 0 ? [`${event.playerId}>bank:${was.cash}`] : [];
        const gotCash = events.flatMap((e) => (e.type === "payment" ? [`${e.from}>${e.to}:${e.amount}`] : []));
        if (JSON.stringify(gotCash) !== JSON.stringify(wantCash)) problems.push(`Bankruptcy paid ${gotCash}, expected ${wantCash}`);
        if (JSON.stringify(after.outOrder) !== JSON.stringify([...before.outOrder, event.playerId])) {
          problems.push(`outOrder is ${after.outOrder} after ${event.playerId} left`);
        }
        const last = before.players.filter((p) => !p.bankrupt).length === 2;
        // With more left, the game still ends if this was the last turn.
        const atLimit = !last && before.turn.number === turnLimitOf(before);
        const onlyBots = !last && !atLimit && onlyBotsRemain(before, [event.playerId]);
        if ((last || atLimit || onlyBots) !== events.some((e) => e.type === "gameOver")) problems.push(`The game ${last || atLimit || onlyBots ? "didn't end" : "ended early"}`);
        if (atLimit || onlyBots) {
          // The gameOver below checks how it ended (with only bots left, the turn may have passed on first).
        } else if (last) {
          if (after.turn.number !== before.turn.number) problems.push("The turn passed on in a finished game");
          if (events.some((e) => e.type === "turnStarted" || e.type === "turnSkipped")) problems.push("A turn started in a finished game");
        } else if (after.currentPlayerIndex === index || after.turn.number <= before.turn.number) {
          problems.push("The turn didn't pass on");
        }
        break;
      }
      case "playerRemoved": {
        const index = before.players.findIndex((p) => p.id === event.playerId);
        const was = before.players[index]!;
        const now = after.players[index]!;
        const { action } = step;
        // One action can remove two players: one leaves, and the others' vote to kick the player on turn is now unanimous.
        const removals = events.filter((e) => e.type === "playerRemoved");
        const turnId = before.players[before.currentPlayerIndex]!.id;
        const turnPassed = removals.some((e) => e.playerId === turnId);
        // Removed by the server, or kicked: by the vote that the last of the others joined, or by the server's removing the one still needed.
        const byServer = step.playerId === SERVER_ID && action.type === "removePlayer" && action.playerId === event.playerId && action.reason === event.reason;
        const byVote = event.reason === "kicked" && before.kick?.playerId === event.playerId && (action.type === "voteKick" || (step.playerId === SERVER_ID && action.type === "removePlayer" && action.playerId !== event.playerId));
        if (!byServer && !byVote) problems.push(`${event.playerId} was removed by ${JSON.stringify(step)}`);
        if (event.reason === "kicked") {
          if (before.kick?.playerId !== event.playerId || index !== before.currentPlayerIndex) problems.push(`${event.playerId} was kicked without a vote on them`);
          const others = before.players.filter((p) => !p.bankrupt && p.id !== event.playerId && !(action.type === "removePlayer" && p.id === action.playerId));
          const votes = [...(before.kick?.votes ?? []), ...(action.type === "voteKick" ? [step.playerId] : [])];
          if (!others.every((p) => votes.includes(p.id))) problems.push(`${event.playerId} was kicked, but ${others.map((p) => p.id).filter((id) => !votes.includes(id))} didn't agree`);
        }
        if (was.bankrupt) problems.push(`${event.playerId} was removed but was already out`);
        if (!now.bankrupt || now.removed !== event.reason) problems.push(`${event.playerId} was removed but is ${JSON.stringify(now)}`);
        // What they owned once an auction of their own tile was settled: all of it goes back to the bank.
        const owned = Object.keys(before.properties)
          .map(Number)
          .filter((i) => before.properties[i]!.owner === event.playerId)
          .sort((a, b) => a - b);
        if (JSON.stringify(event.tiles) !== JSON.stringify(owned)) problems.push(`${event.playerId} left tiles ${event.tiles}, but owned ${owned}`);
        for (const i of owned) {
          const property = after.properties[i]!;
          if (property.owner !== null || property.buildings !== 0 || property.mortgaged) {
            problems.push(`After ${event.playerId} was removed ${plainTileName(i)} is ${JSON.stringify(property)}`);
          }
        }
        const paid = events.filter((e) => e.type === "payment" && e.from === event.playerId);
        const wantPaid = was.cash > 0 ? [`bank:${was.cash}:bankruptcy`] : [];
        const gotPaid = paid.map((e) => (e.type === "payment" ? `${e.to}:${e.amount}:${e.reason}` : ""));
        if (JSON.stringify(gotPaid) !== JSON.stringify(wantPaid)) problems.push(`A removed player paid ${gotPaid}, expected ${wantPaid}`);
        if (JSON.stringify(after.outOrder) !== JSON.stringify([...before.outOrder, ...removals.map((e) => e.playerId)])) {
          problems.push(`outOrder is ${after.outOrder} after ${event.playerId} was removed`);
        }
        const auction = before.turn.stage.type === "auction" ? before.turn.stage : null;
        const theirTurn = index === before.currentPlayerIndex;
        const settled = events.some((e) => e.type === "auctionWon" || e.type === "auctionUnsold");
        if (settled !== (auction !== null && theirTurn)) problems.push(`An auction was ${settled ? "" : "not "}settled when ${event.playerId} was removed`);
        const last = before.players.filter((p) => !p.bankrupt).length - removals.length === 1;
        const atLimit = !last && turnPassed && before.turn.number === turnLimitOf(before);
        const onlyBots = !last && !atLimit && onlyBotsRemain(before, removals.map((e) => e.playerId));
        if ((last || atLimit || onlyBots) !== events.some((e) => e.type === "gameOver")) problems.push(`The game ${last || atLimit || onlyBots ? "didn't end" : "ended early"}`);
        if (!last && !atLimit && !onlyBots) {
          if (turnPassed && (after.players[after.currentPlayerIndex]!.id === turnId || after.turn.number !== before.turn.number + 1)) {
            problems.push("The turn didn't pass on from a removed player");
          }
          if (!turnPassed && (after.currentPlayerIndex !== before.currentPlayerIndex || after.turn.number !== before.turn.number)) {
            problems.push("The turn moved when someone else was removed");
          }
          if (!theirTurn && auction && after.turn.stage.type === "auction") {
            const kept = auction.highBidderId === event.playerId ? { highBid: 0, highBidderId: null } : { highBid: auction.highBid, highBidderId: auction.highBidderId };
            if (after.turn.stage.highBid !== kept.highBid || after.turn.stage.highBidderId !== kept.highBidderId) {
              problems.push(`After ${event.playerId} was removed the auction is ${JSON.stringify(after.turn.stage)}`);
            }
          }
        }
        break;
      }
      case "kickOpened": {
        if (step.playerId !== SERVER_ID || step.action.type !== "openKick" || step.action.playerId !== event.playerId) {
          problems.push(`A kick vote opened by ${JSON.stringify(step)}`);
        }
        if (before.kick !== null && before.kick.turn === before.turn.number) problems.push("A kick vote opened while one was open");
        if (before.players[before.currentPlayerIndex]!.id !== event.playerId) problems.push(`A kick vote opened on ${event.playerId}, but it's ${before.players[before.currentPlayerIndex]!.id}'s turn`);
        if (JSON.stringify(after.kick) !== JSON.stringify({ playerId: event.playerId, turn: before.turn.number, votes: [] })) {
          problems.push(`After the vote opened, kick is ${JSON.stringify(after.kick)}`);
        }
        break;
      }
      case "kickClosed": {
        if (step.playerId !== event.playerId || step.playerId !== before.players[before.currentPlayerIndex]!.id || step.action.type === "voteKick") {
          problems.push(`A kick vote closed by ${JSON.stringify(step)}`);
        }
        if (!before.kick || before.kick.playerId !== event.playerId || before.kick.turn !== before.turn.number) problems.push("A kick vote closed that wasn't open");
        if (after.kick !== null) problems.push("A kick vote is still there after it closed");
        break;
      }
      case "kickVoted": {
        const needed = before.players.filter((p) => !p.bankrupt && p.id !== event.targetId).length;
        if (step.playerId !== event.voterId || step.action.type !== "voteKick") problems.push(`${event.voterId} voted by ${JSON.stringify(step)}`);
        if (!before.kick || before.kick.playerId !== event.targetId || before.kick.votes.includes(event.voterId) || event.voterId === event.targetId) {
          problems.push(`${event.voterId} voted on ${event.targetId} with the vote at ${JSON.stringify(before.kick)}`);
        }
        if (event.needed !== needed || event.votes !== (before.kick?.votes.length ?? 0) + 1 || event.votes > event.needed) {
          problems.push(`The vote counts ${event.votes} of ${event.needed}, expected ${(before.kick?.votes.length ?? 0) + 1} of ${needed}`);
        }
        const kicked = events.some((e) => e.type === "playerRemoved" && e.reason === "kicked");
        if (kicked !== (event.votes === event.needed)) problems.push(`The vote stands at ${event.votes} of ${event.needed} and ${kicked ? "kicked" : "didn't kick"}`);
        if (!kicked && !after.kick?.votes.includes(event.voterId)) problems.push(`${event.voterId}'s vote wasn't kept`);
        break;
      }
      case "turnLimitReached": {
        if (event.turns !== before.turn.number) problems.push(`turnLimitReached says ${event.turns} turns, the turn is ${before.turn.number}`);
        if (events[i + 1]?.type !== "gameOver") problems.push("turnLimitReached wasn't followed by gameOver");
        // The turn ends with endTurn, a bankruptcy, paying the fine or using a card in jail, a failed
        // third roll, or landing on Holiday or Go to Jail: whatever else it was, it must not have ended one.
        if (step.action.type === "closeAuction" || step.action.type === "buy" || step.action.type === "build") {
          problems.push(`The turn limit ended the game after ${step.action.type}`);
        }
        break;
      }
      case "onlyBotsLeft": {
        if (events[i + 1]?.type !== "gameOver") problems.push("onlyBotsLeft wasn't followed by gameOver");
        if (!after.players.filter((p) => !p.bankrupt).every((p) => p.bot)) problems.push("onlyBotsLeft ended a game with a person still in it");
        if (!before.players.some((p) => !p.bankrupt && !p.bot)) problems.push("onlyBotsLeft ended a game that had no person in it");
        if (!events.some((e) => e.type === "wentBankrupt" || e.type === "playerRemoved")) problems.push("onlyBotsLeft came when no person went out");
        break;
      }
      case "gameOver": {
        const endedBy = events[i - 1]?.type;
        if (endedBy === "turnLimitReached" || endedBy === "onlyBotsLeft") {
          // The turn limit, or only bots left: the richest of those still in the game won, and the others are placed below them.
          const ranking = wealthRanking(after);
          if (before.status !== "playing" || after.status !== "finished") problems.push("gameOver didn't finish a game in play");
          if (ranking.length < 2) problems.push(`The game ended (${endedBy}) with ${ranking.length} player in it`);
          if (event.winnerId !== ranking[0]?.id || after.winnerId !== event.winnerId) {
            problems.push(`${event.winnerId} won at the turn limit, but ${ranking[0]?.id} is the richest (${ranking.map((p) => `${p.id} ${wealthOf(after, p.id)}`)})`);
          }
          if (endedBy === "turnLimitReached" && after.turn.number !== before.turn.number) problems.push("The turn passed on in a game that ended at the turn limit");
          const places = finalPlaces(after) ?? [];
          const expected = [...ranking.map((p) => p.id), ...[...after.outOrder].reverse()];
          if (JSON.stringify(places) !== JSON.stringify(expected)) problems.push(`The places are ${places}, expected ${expected}`);
          break;
        }
        // The player who just left: by bankruptcy (the one acting), or removed by the server.
        // A vote that a leaving player completes removes two in one action: the last to go is placed 2nd.
        const gone = events.flatMap((e) => (e.type === "playerRemoved" ? [e.playerId] : []));
        const leaving = gone.at(-1) ?? step.playerId;
        const stayed = before.players.filter((p) => !p.bankrupt && p.id !== leaving && !gone.includes(p.id)).map((p) => p.id);
        if (before.status !== "playing" || after.status !== "finished") problems.push("gameOver didn't finish a game in play");
        if (stayed.length !== 1 || event.winnerId !== stayed[0] || after.winnerId !== event.winnerId) {
          problems.push(`${event.winnerId} won, but ${stayed} stayed in`);
        }
        if (events[i - 1]?.type !== "wentBankrupt" && events[i - 1]?.type !== "playerRemoved") {
          problems.push("gameOver didn't follow a bankruptcy or a removal");
        }
        // 1st the winner, 2nd the player who just left, last the first who ever left.
        const places = finalPlaces(after) ?? [];
        if (places[0] !== event.winnerId || places[1] !== leaving || places.at(-1) !== after.outOrder[0]) {
          problems.push(`The places are ${places}, after ${after.outOrder} went out`);
        }
        break;
      }
      case "tradeOffered":
      case "tradeCountered": {
        if (event.type === "tradeOffered") {
          const was = before.turn.stage.type;
          if (step.action.type !== "offerTrade" || step.playerId !== event.from) {
            problems.push(`tradeOffered by ${event.from} came from ${JSON.stringify(step)}`);
          }
          if (was !== "awaitingRoll" && was !== "awaitingEndTurn") problems.push(`A trade was offered while waiting for ${was}`);
          if (before.players[before.currentPlayerIndex]?.id !== event.from) problems.push(`${event.from} offered a trade on someone else's turn`);
        } else {
          const old = before.offers.find((o) => o.id === event.replaces);
          if (!answered("counterTrade", event.from, event.replaces)) problems.push(`tradeCountered came from ${JSON.stringify(step)}`);
          if (old?.to !== event.from || old.from !== event.to) problems.push(`${event.from} countered ${JSON.stringify(old)}`);
        }
        for (const problem of tradeProblems(before, event.from, event.to, event.give, event.get)) {
          problems.push(`${event.type} is against the rules: ${problem}`);
        }
        if (!movedNothing()) problems.push(`${event.type} changed players or properties`);
        break;
      }
      case "tradeDeclined": {
        if (!answered("declineTrade", event.to, event.offerId)) problems.push(`tradeDeclined came from ${JSON.stringify(step)}`);
        if (!movedNothing()) problems.push("tradeDeclined changed players or properties");
        break;
      }
      case "tradeCancelled": {
        if (event.reason === undefined) {
          if (!answered("cancelTrade", event.from, event.offerId)) problems.push(`tradeCancelled came from ${JSON.stringify(step)}`);
          if (!movedNothing()) problems.push("Withdrawing an offer changed players or properties");
          break;
        }
        // Cancelled automatically: it must really have stopped being possible, or the game is over (the turn limit).
        const offer: TradeOffer | undefined = before.offers.find((o) => o.id === event.offerId);
        if (offer && after.status === "playing" && tradeProblems(after, offer.from, offer.to, offer.give, offer.get).length === 0) {
          problems.push(`Offer ${event.offerId} was cancelled (${event.reason}) but is still possible`);
        }
        break;
      }
      case "tradeAccepted": {
        const was = before.offers.find((o) => o.id === event.offerId);
        const accepted = { id: event.offerId, from: event.from, to: event.to, give: event.give, get: event.get };
        if (JSON.stringify(was) !== JSON.stringify(accepted)) {
          problems.push(`tradeAccepted for ${JSON.stringify(accepted)}, but the offer waiting was ${JSON.stringify(was)}`);
          break;
        }
        if (!answered("acceptTrade", event.to, event.offerId)) problems.push(`tradeAccepted came from ${JSON.stringify(step)}`);
        if (before.turn.stage.type === "auction") problems.push("A trade was accepted during an auction");
        for (const problem of tradeProblems(before, event.from, event.to, event.give, event.get)) {
          problems.push(`An accepted trade is against the rules: ${problem}`);
        }
        // Tiles: exactly the traded ones changed owner; buildings and mortgages stayed as they were.
        const newOwner = new Map<number, PlayerId>([
          ...event.give.tiles.map((i) => [i, event.to] as const),
          ...event.get.tiles.map((i) => [i, event.from] as const),
        ]);
        for (const [index, now] of Object.entries(after.properties)) {
          const was2 = before.properties[Number(index)]!;
          const expectedOwner = newOwner.get(Number(index)) ?? was2.owner;
          if (now.owner !== expectedOwner || now.buildings !== was2.buildings || now.mortgaged !== was2.mortgaged) {
            problems.push(`After the trade ${plainTileName(Number(index))} is ${JSON.stringify(now)}, expected owner ${expectedOwner} and ${JSON.stringify({ buildings: was2.buildings, mortgaged: was2.mortgaged })}`);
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
        const payments = events.filter((e) => e.type === "payment" && !e.debt);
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
          problems.push(`An auction started on ${plainTileName(event.tileIndex)} but the game doesn't wait for one`);
        }
        break;
      }
      case "auctionStarted": {
        const stage = after.turn.stage;
        if (step.action.type !== "decline") problems.push(`An auction started after ${step.action.type}`);
        if (stage.type !== "auction" || stage.highBid !== 0 || stage.highBidderId !== null) {
          problems.push(`A new auction on ${plainTileName(event.tileIndex)} isn't empty: ${JSON.stringify(stage)}`);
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
        // Removing the player whose tile it is ends the auction too; a bid of theirs is withdrawn first.
        const { action } = step;
        const byRemoval = action.type === "removePlayer" && action.playerId === before.players[before.currentPlayerIndex]!.id;
        if (was.type !== "auction" || (action.type !== "closeAuction" && !byRemoval)) {
          problems.push(`An auction was won on ${step.action.type}`);
          break;
        }
        if (byRemoval && was.highBidderId === action.playerId) problems.push(`${event.playerId} won with the removed player's bid`);
        if (was.highBidderId !== event.playerId || was.highBid !== event.price || was.tileIndex !== event.tileIndex) {
          problems.push(`${event.playerId} won ${plainTileName(event.tileIndex)} at $${event.price}, but the auction said ${JSON.stringify(was)}`);
        }
        if (before.properties[event.tileIndex]?.owner !== null || after.properties[event.tileIndex]?.owner !== event.playerId) {
          problems.push(`${event.playerId} won ${plainTileName(event.tileIndex)} but owns it: ${after.properties[event.tileIndex]?.owner}`);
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
          problems.push(`Winning ${plainTileName(event.tileIndex)} wasn't followed by its payment`);
        }
        // After a removal the turn passes: the playerRemoved check covers what follows.
        if (!byRemoval) problems.push(...checkAfterAuction(before, after));
        break;
      }
      case "auctionUnsold": {
        const was = before.turn.stage;
        const { action } = step;
        const byRemoval = action.type === "removePlayer" && action.playerId === before.players[before.currentPlayerIndex]!.id;
        const noBid = was.type === "auction" && (was.highBidderId === null || (byRemoval && was.highBidderId === action.playerId));
        if (was.type !== "auction" || !noBid || (action.type !== "closeAuction" && !byRemoval)) {
          problems.push(`An auction ended unsold after ${JSON.stringify(step.action)} with ${JSON.stringify(was)}`);
        }
        if (after.properties[event.tileIndex]?.owner !== null) problems.push(`${plainTileName(event.tileIndex)} has an owner after an unsold auction`);
        if (!byRemoval) problems.push(...checkAfterAuction(before, after));
        break;
      }
      case "bought": {
        const tile = BOARD[event.tileIndex];
        if (after.properties[event.tileIndex]?.owner !== event.playerId) {
          problems.push(`${event.playerId} bought ${plainTileName(event.tileIndex)} but doesn't own it`);
        }
        if (!tile || !isOwnable(tile) || event.price !== tile.price) problems.push(`Bought ${plainTileName(event.tileIndex)} at $${event.price}`);
        break;
      }
      case "built": {
        const tile = BOARD[event.tileIndex];
        const was = before.properties[event.tileIndex]?.buildings ?? 0;
        const now = after.properties[event.tileIndex]?.buildings;
        if (tile?.type !== "property") {
          problems.push(`Built on ${plainTileName(event.tileIndex)}, which isn't a colour property`);
          break;
        }
        if (now !== event.buildings || now !== was + 1) {
          problems.push(`Built on ${plainTileName(tile.index)}: it had ${was}, the event says ${event.buildings}, it has ${now}`);
        }
        if (event.cost !== tile.houseCost) problems.push(`Building on ${plainTileName(tile.index)} cost $${event.cost}, not $${tile.houseCost}`);
        if (
          next?.type !== "payment" ||
          next.reason !== "building" ||
          next.from !== event.playerId ||
          next.to !== "bank" ||
          next.amount !== tile.houseCost
        ) {
          problems.push(`Building on ${plainTileName(tile.index)} wasn't followed by its payment`);
        }
        break;
      }
      case "soldBuilding": {
        const tile = BOARD[event.tileIndex];
        const was = before.properties[event.tileIndex]?.buildings ?? 0;
        const now = after.properties[event.tileIndex]?.buildings;
        if (tile?.type !== "property") {
          problems.push(`Sold a building on ${plainTileName(event.tileIndex)}, which isn't a colour property`);
          break;
        }
        if (now !== event.buildings || now !== was - 1) {
          problems.push(`Sold on ${plainTileName(tile.index)}: it had ${was}, the event says ${event.buildings}, it has ${now}`);
        }
        const value = expectedSale(tile.houseCost);
        if (event.amount !== value) problems.push(`A building on ${plainTileName(tile.index)} sold for $${event.amount}, not $${value}`);
        if (
          next?.type !== "payment" ||
          next.reason !== "buildingSale" ||
          next.from !== "bank" ||
          next.to !== event.playerId ||
          next.amount !== value
        ) {
          problems.push(`Selling on ${plainTileName(tile.index)} wasn't followed by its payment`);
        }
        break;
      }
      case "mortgaged":
      case "unmortgaged": {
        const tile = BOARD[event.tileIndex];
        if (!tile || !isOwnable(tile)) {
          problems.push(`${event.type} on ${plainTileName(event.tileIndex)}, which can't be owned`);
          break;
        }
        const mortgaging = event.type === "mortgaged";
        if (before.properties[tile.index]?.mortgaged !== !mortgaging || after.properties[tile.index]?.mortgaged !== mortgaging) {
          problems.push(`${event.type} on ${plainTileName(tile.index)}, but it went from ${before.properties[tile.index]?.mortgaged} to ${after.properties[tile.index]?.mortgaged}`);
        }
        const amount = mortgaging ? event.amount : event.cost;
        const expected = mortgaging ? expectedMortgage(tile.price) : expectedUnmortgage(tile.price);
        if (amount !== expected) problems.push(`${event.type} on ${plainTileName(tile.index)} for $${amount}, not $${expected}`);
        const [from, to] = mortgaging ? ["bank", event.playerId] : [event.playerId, "bank"];
        if (
          next?.type !== "payment" ||
          next.reason !== (mortgaging ? "mortgage" : "unmortgage") ||
          next.from !== from ||
          next.to !== to ||
          next.amount !== expected
        ) {
          problems.push(`${event.type} on ${plainTileName(tile.index)} wasn't followed by its payment`);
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
        // Removing the player whose tile is auctioned ends the auction too (checked with auctionWon).
        if (event.reason === "auction" && step.action.type !== "closeAuction" && step.action.type !== "removePlayer") {
          problems.push(`An auction payment after ${step.action.type}`);
        }
        break;
      }
      case "rentWaived": {
        const tile = BOARD[event.tileIndex];
        const quote = tile && isOwnable(tile) ? rentQuote(after, tile) : null;
        if (quote?.type !== "waived" || quote.reason !== event.reason) {
          problems.push(`Rent on ${plainTileName(event.tileIndex)} waived (${event.reason}) but the quote is ${JSON.stringify(quote)}`);
        }
        break;
      }
      case "drewCard": {
        const effect = CARDS[event.deck][event.cardId]?.effect;
        // "Every player" cards charge each of the others, in turn order after the player who drew.
        if (effect?.kind === "payEach" || effect?.kind === "collectFromEach") {
          const at = before.players.findIndex((p) => p.id === event.playerId);
          const others = [...before.players.slice(at + 1), ...before.players.slice(0, at)].filter((p) => !p.bankrupt);
          const want = others.map((o) =>
            effect.kind === "payEach" ? `${event.playerId}>${o.id}:${effect.amount}` : `${o.id}>${event.playerId}:${effect.amount}`,
          );
          const got = charged.filter((c) => c.at > i && c.reason === "card").map((c) => `${c.from}>${c.to}:${c.amount}`);
          if (JSON.stringify(got) !== JSON.stringify(want)) problems.push(`The card charged ${got}, expected ${want}`);
        }
        if (effect?.kind === "repairs") {
          let cost = 0;
          for (const property of Object.values(after.properties)) {
            if (property.owner !== event.playerId) continue;
            cost += property.buildings === HOTEL ? effect.perHotel : property.buildings * effect.perHouse;
          }
          const paid = charged.find((c) => c.at === i + 1 && c.reason === "card" && c.from === event.playerId)?.amount ?? 0;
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
        if (!events.some((e) => e.type === "turnStarted")) problems.push(`A turn was skipped on ${step.action.type}`);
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

/** The waiting list changes exactly as the trade events say, with each new offer taking the next id. */
function checkOfferList(before: GameState, after: GameState, events: GameEvent[]): string[] {
  const problems: string[] = [];
  let waiting: TradeOffer[] = [...before.offers];
  let nextId = before.nextOfferId;
  for (const event of events) {
    switch (event.type) {
      case "tradeOffered":
      case "tradeCountered": {
        if (event.type === "tradeCountered") {
          if (!waiting.some((o) => o.id === event.replaces)) problems.push(`A counter to offer ${event.replaces}, which wasn't waiting`);
          waiting = waiting.filter((o) => o.id !== event.replaces);
        }
        if (event.offerId !== nextId) problems.push(`A new offer got id ${event.offerId}, not ${nextId}`);
        nextId += 1;
        waiting.push({ id: event.offerId, from: event.from, to: event.to, give: event.give, get: event.get });
        break;
      }
      case "tradeAccepted":
      case "tradeDeclined":
      case "tradeCancelled": {
        const offer = waiting.find((o) => o.id === event.offerId);
        if (offer?.from !== event.from || offer.to !== event.to) {
          problems.push(`${event.type} for offer ${event.offerId}, but waiting under that id: ${JSON.stringify(offer)}`);
        }
        waiting = waiting.filter((o) => o.id !== event.offerId);
        break;
      }
    }
  }
  if (JSON.stringify(waiting) !== JSON.stringify(after.offers)) {
    problems.push(`The waiting offers are ${JSON.stringify(after.offers)}, the events say ${JSON.stringify(waiting)}`);
  }
  if (after.nextOfferId !== nextId) problems.push(`The next offer id is ${after.nextOfferId}, expected ${nextId}`);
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

/**
 * The current player must be able to move the turn on, whatever offers wait,
 * and nobody else can act except to bid and to answer or withdraw their offers.
 */
function checkOptions(state: GameState): string[] {
  const problems: string[] = [];
  const current = state.players[state.currentPlayerIndex];
  if (!current) return problems;
  const available = availableActions(state, current.id);
  if (available.includes("declareBankruptcy") !== mayGoBankrupt(state, current.id)) {
    problems.push(`${current.id} may declare bankruptcy: ${available.includes("declareBankruptcy")}, expected ${mayGoBankrupt(state, current.id)}`);
  }
  if (state.status === "finished") {
    for (const player of state.players) {
      const left = availableActions(state, player.id);
      if (left.length > 0) problems.push(`${player.id} may still ${left} in a finished game`);
    }
    return problems;
  }
  if (!available.some((type) => !isTradeActionType(type))) problems.push(`${current.id} is stuck at ${state.turn.stage.type}`);
  if (mustRaise(state)) {
    const playingOn = available.filter((type) => PLAYS_ON.has(type));
    if (playingOn.length > 0) problems.push(`${current.id} owes $${owedBy(state, current.id)} but may still ${playingOn}`);
  } else if (state.turn.stage.type !== "auction") {
    // Anyone with nothing to raise, whatever others owe, can take the turn onwards.
    const onwards = {
      awaitingRoll: "roll",
      awaitingBuyDecision: "decline",
      awaitingTaxChoice: "payTaxFlat",
      awaitingEndTurn: "endTurn",
    } as const;
    const next = onwards[state.turn.stage.type];
    if (!available.includes(next)) problems.push(`${current.id} can't ${next} with nothing to raise`);
  }
  for (const type of TILE_ACTION_TYPES) {
    if (available.includes(type) !== actionTiles(state, current.id, type).length > 0) {
      problems.push(`${type} is listed or not, but its tiles say otherwise`);
    }
  }
  const stage = state.turn.stage;
  const auction = stage.type === "auction" ? stage : null;
  for (const other of state.players) {
    const actions = availableActions(state, other.id);
    // Answering and withdrawing offers, on anyone's turn; accepting waits for an auction to end.
    const asked = !other.bankrupt && state.offers.some((o) => o.to === other.id);
    const offering = !other.bankrupt && state.offers.some((o) => o.from === other.id);
    const answers = [
      ["acceptTrade", asked && !auction],
      ["declineTrade", asked],
      ["counterTrade", asked],
      ["cancelTrade", offering],
    ] as const;
    for (const [type, allowed] of answers) {
      if (actions.includes(type) !== allowed) problems.push(`${other.id}: ${type} is ${actions.includes(type)}, expected ${allowed}`);
    }
    // Voting to kick: any other player still in the game, while a vote is open (and not in an auction), until they have voted.
    const kick = openKickVote(state);
    const mayVote = !other.bankrupt && !auction && kick !== null && other.id !== kick.playerId && !kick.votes.includes(other.id);
    if (actions.includes("voteKick") !== mayVote) problems.push(`${other.id}: voteKick is ${actions.includes("voteKick")}, expected ${mayVote}`);
    const rest = actions.filter((type) => !isOfferActionType(type) && type !== "voteKick");
    if (!auction) {
      if (other.id !== current.id && rest.length > 0) problems.push(`${other.id} can act during ${current.id}'s turn: ${rest}`);
      continue;
    }
    // In an auction every player still in the game may close it, and bid unless they lead or can't afford the least.
    const least = auction.highBidderId === null ? AUCTION.minBid : auction.highBid + AUCTION.minRaise;
    const mayBid = !other.bankrupt && other.id !== auction.highBidderId && other.cash >= least;
    if (actions.includes("closeAuction") === other.bankrupt) problems.push(`${other.id}: closing the auction is ${actions.includes("closeAuction")}`);
    if (actions.includes("bid") !== mayBid) problems.push(`${other.id} with $${other.cash} may bid: ${mayBid}, the engine says ${actions.includes("bid")}`);
    if (other.id !== current.id && rest.some((a) => a !== "bid" && a !== "closeAuction")) {
      problems.push(`${other.id} can do more than bid or close during an auction: ${rest}`);
    }
  }
  // Offering is only for before the roll and after the move.
  if (!auction && (stage.type === "awaitingRoll" || stage.type === "awaitingEndTurn")) {
    const someone = state.players.some((p) => p.id !== current.id && !p.bankrupt);
    if (available.includes("offerTrade") && !someone) problems.push("offerTrade is listed with no other players in the game");
  }
  return problems;
}
