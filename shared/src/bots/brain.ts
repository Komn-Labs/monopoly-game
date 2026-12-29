/**
 * The bot brain (docs/BOTS.md): the move a computer player makes now.
 *
 * A bot is a player, not a rule. It only ever chooses from what the engine
 * offers (`availableActions`, `actionTiles`, `actionOffers`) and sends
 * ordinary actions, like a person pressing buttons. It uses its own `random`
 * (for its small mistakes and its bids), never the game's generator.
 *
 * What it promises, whatever its personality and skill:
 *   - every move it returns is allowed right now;
 *   - on its own turn it always has a move (null only when the game isn't
 *     waiting for it, or in an auction it doesn't want to bid in);
 *   - Income Tax: the cheaper choice;
 *   - owing money: it raises it in a sensible order (lone tiles mortgaged
 *     first, houses sold last), and declares bankruptcy only when nothing is
 *     left to sell or mortgage;
 *   - it never buys, bids or builds so that it couldn't pay the worst rent it
 *     could land on next, even by mistake;
 *   - trades (trading.ts): it accepts only trades worth more to it than what
 *     it gives up, never gives a whole set away cheaply, and sends its own
 *     offers rarely, mostly to complete a set. It needs a `BotMemory`, kept by
 *     whoever runs it, to send offers; without one it only answers them.
 */
import type { GameAction, GameActionType } from "../actions.js";
import { actionOffers, actionTiles, availableActions } from "../applyAction.js";
import { BOARD, HOTEL, buildingSaleValue, mortgageValue, unmortgageCost, type OwnableTile, type PropertyTile } from "../board.js";
import { minimumBid } from "../rules/auction.js";
import { amountOwed } from "../rules/debt.js";
import { taxChoices } from "../rules/tax.js";
import type { GameState, Player, PlayerId } from "../types.js";
import { formatMoney, tileName, wordsOf } from "../words.js";
import { STYLES, mistakeChance, type BotPersonality, type StyleNumbers } from "./personality.js";
import { answerOffer, makeOffer, type BotMemory } from "./trading.js";
import { boardDanger, ownedOfType, raisableMoney, rentAhead, setStanding, tileValue } from "./value.js";

/** A bot's move and, for tests and the tournament, why it chose it. */
export interface BotChoice {
  action: GameAction | null;
  reason: string;
  /** Set when the choice was one of its small mistakes: what it did differently. */
  mistake?: string;
  /** How many choices it weighed where a mistake could have happened. */
  chances?: number;
}

/**
 * The move bot `botId` makes now, or null when the game isn't waiting for it
 * (another player's turn, or an auction it doesn't want to bid in).
 */
export function chooseBotMove(state: GameState, botId: PlayerId, personality: BotPersonality, random: () => number, memory?: BotMemory): GameAction | null {
  return explainBotMove(state, botId, personality, random, memory).action;
}

/** `chooseBotMove`, with the reason for the choice. */
export function explainBotMove(state: GameState, botId: PlayerId, personality: BotPersonality, random: () => number, memory?: BotMemory): BotChoice {
  if (state.status !== "playing") return { action: null, reason: "the game is over" };
  const me = state.players.find((p) => p.id === botId);
  if (!me || me.bankrupt) return { action: null, reason: "not in the game" };

  const allowed = new Set<GameActionType>(availableActions(state, botId));
  const ctx: Context = {
    state,
    me,
    style: STYLES[personality.style],
    allowed,
    random,
    memory,
    chances: 0,
    mistake: null,
    slip: () => {
      ctx.chances++;
      return random() < mistakeChance(personality.skill);
    },
  };

  // An offer made to it: accept it or turn it down (at once; the screen adds a person's pause).
  const canDecline = actionOffers(state, botId, "declineTrade");
  const canAccept = actionOffers(state, botId, "acceptTrade");
  for (const offer of state.offers) {
    if (offer.to !== botId || !canDecline.includes(offer.id)) continue;
    const answer = answerOffer(ctx, offer, canAccept.includes(offer.id));
    if (answer?.mistake) ctx.mistake = answer.mistake;
    if (answer) return { action: answer.action, reason: answer.reason, chances: ctx.chances, ...(ctx.mistake ? { mistake: ctx.mistake } : {}) };
  }

  // A vote to kick the player who isn't playing needs every other player: a bot agrees once a person has voted, and never
  // starts it, or bots alone would throw out a person who thinks for 30 s (online only; the server opens the vote).
  const personVoted = state.players.some((p) => !p.bot && state.kick?.votes.includes(p.id));
  if (personVoted && allowed.has("voteKick")) return { action: { type: "voteKick" }, reason: "votes to kick the player who isn't playing" };

  const stage = state.turn.stage;
  const withMistake = (choice: BotChoice): BotChoice => ({ ...choice, chances: ctx.chances, ...(ctx.mistake ? { mistake: ctx.mistake } : {}) });
  if (stage.type === "auction") return withMistake(auctionMove(ctx));
  if (state.players[state.currentPlayerIndex]?.id !== botId) return { action: null, reason: "not its turn" };

  const choice = turnMove(ctx);
  // A move the engine wouldn't take is a mistake in the brain: never send it. Play on safely instead.
  if (choice.action && !isAllowed(ctx, choice.action)) return fallback(ctx, `planned ${choice.action.type}, which is not allowed`);
  if (!choice.action) return fallback(ctx, "had no plan");
  return withMistake(choice);
}

interface Context {
  state: GameState;
  me: Player;
  style: StyleNumbers;
  allowed: Set<GameActionType>;
  random: () => number;
  /** What it remembers of its own offers (trading.ts), when its runner keeps it. */
  memory: BotMemory | undefined;
  /** True now and then (2–8 % by skill): this choice is a small mistake. */
  slip: () => boolean;
  /** Choices weighed where a mistake could happen, and the mistake made, if any. */
  chances: number;
  mistake: string | null;
}

// ---------------------------------------------------------------------------
// Its own turn.
// ---------------------------------------------------------------------------

function turnMove(ctx: Context): BotChoice {
  const { state, me } = ctx;
  if (amountOwed(state, me.id) > 0) return raiseMoney(ctx);

  const stage = state.turn.stage;
  switch (stage.type) {
    case "awaitingBuyDecision":
      return buyOrDecline(ctx, stage.tileIndex);
    case "awaitingTaxChoice":
      return payTax(ctx);
    case "awaitingRoll":
      return offerSomething(ctx) ?? improve(ctx) ?? (me.inJail ? leaveJail(ctx) : { action: { type: "roll" }, reason: "rolls" });
    case "awaitingEndTurn":
      return offerSomething(ctx) ?? improve(ctx) ?? { action: { type: "endTurn" }, reason: "ends its turn" };
    default:
      return { action: null, reason: "nothing to do" };
  }
}

/** A trade offer of its own, now and then (trading.ts). */
function offerSomething(ctx: Context): BotChoice | null {
  if (!ctx.allowed.has("offerTrade")) return null;
  const offer = makeOffer(ctx, ctx.memory);
  return offer ? { action: offer.action, reason: offer.reason } : null;
}

/** The worst rent it could land on next, and the money it could find to pay it. */
function safety(ctx: Context): { worstRent: number; raisable: number } {
  return { worstRent: rentAhead(ctx.state, ctx.me.id).worst, raisable: raisableMoney(ctx.state, ctx.me.id) };
}

/**
 * Whether, after spending `spend` (and gaining `extraRaisable` it could raise
 * later, such as the new tile's mortgage), it could still pay the worst rent
 * it can see coming.
 */
function canStillPayRent(ctx: Context, spend: number, extraRaisable: number): boolean {
  const { worstRent, raisable } = safety(ctx);
  return ctx.me.cash - spend + raisable + extraRaisable >= worstRent;
}

function buyOrDecline(ctx: Context, tileIndex: number): BotChoice {
  const tile = BOARD[tileIndex] as OwnableTile;
  if (!ctx.allowed.has("buy")) return { action: { type: "decline" }, reason: `can't afford ${tileName(ctx.state, tile.index)}` };

  const value = tileValue(ctx.state, ctx.me.id, tileIndex);
  const cashAfter = ctx.me.cash - tile.price;
  let reserve = ctx.style.buyReserve;
  if (value >= tile.price * 1.5) reserve = Math.min(reserve, 25); // completes a set, or blocks one: worth stretching for
  else if (value >= tile.price * 1.3) reserve = Math.round(reserve / 2); // on the way to a set
  else if (value < tile.price) reserve = Math.round(reserve * 1.5); // a set it can't easily complete
  const safe = canStillPayRent(ctx, tile.price, mortgageValue(tile));

  let wants = safe && cashAfter >= reserve;
  // A small mistake: the other choice, but never a purchase it couldn't afford to make.
  if (ctx.slip() && (wants || safe)) {
    wants = !wants;
    ctx.mistake = wants ? `buys ${tileName(ctx.state, tile.index)} though it meant to keep its money` : `passes on ${tileName(ctx.state, tile.index)} though it meant to buy`;
  }
  return wants
    ? { action: { type: "buy" }, reason: `buys ${tileName(ctx.state, tile.index)} (${formatMoney(tile.price, ctx.state)}, worth ${formatMoney(value, ctx.state)} to it)` }
    : { action: { type: "decline" }, reason: `declines ${tileName(ctx.state, tile.index)} (keeps ${formatMoney(reserve, ctx.state)}${safe ? "" : ", rent ahead"})` };
}

/** Income Tax: whichever is cheaper (the flat amount on a tie). Never a mistake here. */
function payTax(ctx: Context): BotChoice {
  const choices = taxChoices(ctx.state, ctx.me);
  if (choices && ctx.allowed.has("payTaxPercent") && choices.percent < choices.flat) {
    return { action: { type: "payTaxPercent" }, reason: `pays ${choices.rate}% (${formatMoney(choices.percent, ctx.state)}), less than ${formatMoney(choices.flat, ctx.state)}` };
  }
  return { action: { type: "payTaxFlat" }, reason: "pays the flat tax" };
}

/**
 * In jail: get out at once (a card first, else the fine), or, for a careful
 * bot once the board is dangerous, stay and roll for doubles. Without the cash
 * for the fine it rolls.
 */
function leaveJail(ctx: Context): BotChoice {
  const danger = boardDanger(ctx.state, ctx.me.id);
  let stay = ctx.style.jail === "stayLate" && danger.bought >= 0.7 && danger.othersBuilt;
  // Paying leaves at least a little money: otherwise roll.
  const canPay = ctx.allowed.has("useJailCard") || (ctx.allowed.has("payJailFine") && ctx.me.cash >= 150);
  const { fine, jail, jailCard, jailFine } = wordsOf(ctx.state);
  if (ctx.slip()) {
    stay = !stay;
    ctx.mistake = stay ? `stays in ${jail.place} though it meant to leave` : `leaves ${jail.place} though it meant to stay`;
  }
  if (!stay && canPay) {
    return ctx.allowed.has("useJailCard")
      ? { action: { type: "useJailCard" }, reason: `uses ${jailCard.a}` }
      : { action: { type: "payJailFine" }, reason: `pays the ${jailFine}` };
  }
  return { action: { type: "roll" }, reason: stay ? `stays in ${jail.place}, rolling for doubles` : `rolls for doubles (can't spare the ${fine})` };
}

/**
 * Before rolling or ending its turn: pay off a mortgage, or build a house,
 * when it can spare the money. Null when there is nothing it wants to do.
 */
function improve(ctx: Context): BotChoice | null {
  return unmortgageSomething(ctx) ?? buildSomething(ctx);
}

function unmortgageSomething(ctx: Context): BotChoice | null {
  if (!ctx.allowed.has("unmortgage")) return null;
  const { state, me, style } = ctx;
  const rank = (index: number): number => {
    const tile = BOARD[index]!;
    if (tile.type === "property") {
      const standing = setStanding(state, me.id, tile.group);
      return standing.mine === standing.size ? 0 : 2; // a whole set first: it can then be built on
    }
    return tile.type === "station" ? 1 : 3;
  };
  const tiles = actionTiles(state, me.id, "unmortgage").sort((a, b) => rank(a) - rank(b) || a - b);
  for (const index of tiles) {
    const tile = BOARD[index] as OwnableTile;
    const cost = unmortgageCost(tile);
    if (me.cash - cost < style.unmortgageReserve) continue;
    if (!canStillPayRent(ctx, cost, mortgageValue(tile))) continue;
    if (ctx.slip()) {
      ctx.mistake = `leaves the mortgage on ${tileName(ctx.state, tile.index)} for now`;
      return null;
    }
    return { action: { type: "unmortgage", tileIndex: index }, reason: `pays off the mortgage on ${tileName(ctx.state, tile.index)}` };
  }
  return null;
}

function buildSomething(ctx: Context): BotChoice | null {
  if (!ctx.allowed.has("build")) return null;
  const { state, me, style } = ctx;
  // The house that adds the most rent for its cost first.
  const gain = (index: number): number => {
    const tile = BOARD[index] as PropertyTile;
    const now = state.properties[index]!.buildings;
    return (tile.rent[now + 1]! - tile.rent[now]!) / tile.houseCost;
  };
  const tiles = actionTiles(state, me.id, "build").sort((a, b) => gain(b) - gain(a) || a - b);
  for (const index of tiles) {
    const tile = BOARD[index] as PropertyTile;
    const buildings = state.properties[index]!.buildings;
    // A careful bot stops at three houses (the best rent for the money) until it is well off.
    if (buildings >= style.houseCap && me.cash - tile.houseCost < style.richAt) continue;
    if (me.cash - tile.houseCost < style.buildReserve) continue;
    // A house sells back for half: count only that half as money it could raise.
    if (!canStillPayRent(ctx, tile.houseCost, buildingSaleValue(tile))) continue;
    if (ctx.slip()) {
      ctx.mistake = `skips building on ${tileName(ctx.state, tile.index)} this time`;
      return null;
    }
    const { house, hotel } = wordsOf(ctx.state);
    const what = buildings + 1 === HOTEL ? hotel.a : `${house.one} ${buildings + 1}`;
    return { action: { type: "build", tileIndex: index }, reason: `builds ${what} on ${tileName(ctx.state, tile.index)}` };
  }
  return null;
}

/**
 * Owing money on its turn: raise it, losing as little rent as possible. Lone
 * tiles are mortgaged first (utilities, then the cheapest), then stations,
 * then whole sets without houses; houses are sold last, from the set where
 * they earn least. Bankruptcy only when nothing is left.
 */
function raiseMoney(ctx: Context): BotChoice {
  const { state, me } = ctx;
  const mortgageable = actionTiles(state, me.id, "mortgage");
  if (mortgageable.length > 0) {
    const index = mortgageable.sort((a, b) => keepScore(state, me.id, a) - keepScore(state, me.id, b) || a - b)[0]!;
    return { action: { type: "mortgage", tileIndex: index }, reason: `mortgages ${tileName(ctx.state, index)} to pay what it owes` };
  }
  const sellable = actionTiles(state, me.id, "sellBuilding");
  if (sellable.length > 0) {
    // The house whose loss costs the least rent for the money it brings.
    const loss = (index: number): number => {
      const tile = BOARD[index] as PropertyTile;
      const now = state.properties[index]!.buildings;
      return (tile.rent[now]! - tile.rent[now - 1]!) / buildingSaleValue(tile);
    };
    const index = sellable.sort((a, b) => loss(a) - loss(b) || a - b)[0]!;
    return { action: { type: "sellBuilding", tileIndex: index }, reason: `sells a building on ${tileName(ctx.state, index)} to pay what it owes` };
  }
  if (ctx.allowed.has("declareBankruptcy")) {
    return { action: { type: "declareBankruptcy" }, reason: `can't pay ${formatMoney(amountOwed(state, me.id), ctx.state)}: nothing left to sell or mortgage` };
  }
  return { action: null, reason: "owes, with nothing it can do" };
}

/** How much it wants to keep a tile it could mortgage: lower goes first. */
function keepScore(state: GameState, playerId: PlayerId, index: number): number {
  const tile = BOARD[index]!;
  if (tile.type === "utility") return 100 + 50 * ownedOfType(state, playerId, "utility");
  if (tile.type === "station") return 300 + 100 * ownedOfType(state, playerId, "station");
  if (tile.type !== "property") return 0;
  const standing = setStanding(state, playerId, tile.group);
  // A lone tile costs little rent to mortgage; a whole set much more, and stops its houses.
  return standing.mine === standing.size ? 2000 + tile.price : 200 + tile.price;
}

// ---------------------------------------------------------------------------
// Auctions: any player may bid, on or off their turn.
// ---------------------------------------------------------------------------

function auctionMove(ctx: Context): BotChoice {
  const { state, me, style } = ctx;
  const stage = state.turn.stage;
  if (stage.type !== "auction") return { action: null, reason: "no auction" };
  if (stage.highBidderId === me.id) return { action: null, reason: "holds the highest bid" };
  if (!ctx.allowed.has("bid")) return { action: null, reason: "can't bid" };

  const tile = BOARD[stage.tileIndex] as OwnableTile;
  const value = tileValue(state, me.id, stage.tileIndex);
  // Up to its personality's share of the price, plus part of what the tile adds to a set
  // (all of it for a trader), keeping half its usual reserve.
  const premium = Math.max(0, value - tile.price) * style.setPremium;
  let limit = Math.floor(Math.min(tile.price * style.bidFactor + premium, me.cash - style.buyReserve / 2));
  const meant = limit;
  if (ctx.slip()) limit += 10; // a small mistake: a little over its limit
  // Never so much that it couldn't pay the rent it can see coming.
  const { worstRent, raisable } = safety(ctx);
  limit = Math.min(limit, me.cash + raisable + mortgageValue(tile) - worstRent, me.cash);

  const least = minimumBid(state)!;
  if (least > limit) return { action: null, reason: `stops at ${formatMoney(Math.max(0, limit), ctx.state)} for ${tileName(ctx.state, tile.index)}` };
  // People bid in round numbers and in steps: open at about half the price, raise by about a twelfth.
  const step = Math.max(5, roundUp(tile.price * 0.08, 5));
  const wanted = stage.highBidderId === null ? roundUp(tile.price * (0.4 + 0.2 * ctx.random()), 10) : roundUp(stage.highBid + step, 5);
  const amount = Math.max(least, Math.min(wanted, limit));
  if (amount > meant) ctx.mistake = `bids ${formatMoney(amount, ctx.state)}, over its limit of ${formatMoney(meant, ctx.state)}`;
  return { action: { type: "bid", amount }, reason: `bids ${formatMoney(amount, ctx.state)} for ${tileName(ctx.state, tile.index)} (up to ${formatMoney(limit, ctx.state)})` };
}

const roundUp = (n: number, to: number) => Math.ceil(n / to) * to;

// ---------------------------------------------------------------------------
// Checking its own choice.
// ---------------------------------------------------------------------------

function isAllowed(ctx: Context, action: GameAction): boolean {
  if (!ctx.allowed.has(action.type)) return false;
  if ("tileIndex" in action) return actionTiles(ctx.state, ctx.me.id, action.type).includes(action.tileIndex);
  if (action.type === "bid") {
    const least = minimumBid(ctx.state);
    return least !== null && action.amount >= least && action.amount <= ctx.me.cash;
  }
  if ("offerId" in action) return actionOffers(ctx.state, ctx.me.id, action.type).includes(action.offerId);
  return true;
}

/** When its plan can't be followed: the move that keeps the game going with the least harm. */
function fallback(ctx: Context, why: string): BotChoice {
  const order: GameActionType[] = ["roll", "endTurn", "payTaxFlat", "decline"];
  for (const type of order) {
    if (ctx.allowed.has(type)) return { action: { type } as GameAction, reason: `fallback (${why}): ${type}` };
  }
  if (amountOwed(ctx.state, ctx.me.id) > 0) {
    const raise = raiseMoney(ctx);
    if (raise.action) return { ...raise, reason: `fallback (${why}): ${raise.reason}` };
  }
  return { action: null, reason: `fallback (${why}): nothing allowed` };
}
