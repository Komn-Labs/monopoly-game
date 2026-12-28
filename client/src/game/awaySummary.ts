/**
 * "While you were away" (13.4): what happened in the moves a player missed, in a few lines, read from the
 * engine's own events: who bought what, money paid to and by them, trades, the turn. Plain code, so it is
 * tested without a page.
 */
import { tileName, wordsOf, type Account, type GameEvent, type GameState, type PaymentReason, type PlayerId, type Themed } from "@game/shared";
import { formatMoney } from "./format.js";
import { potName, startName } from "./words.js";

/** A move the player missed: its events, and the game once it was made (names and colours are read from it). */
export interface MissedMove {
  events: GameEvent[];
  after: GameState;
}

export interface AwaySummary {
  /** What happened, oldest first. */
  lines: readonly string[];
  /** Who owes the player money now, and whom the player owes. */
  debts: string[];
  /** Offers to the player that wait for their answer now. */
  offers: string[];
  /** Whose turn it is: "your turn", or the player's name; `until`: when the turn clock ends the player's time (`Date.now()` time). */
  turn: { mine: boolean; text: string; until: number | null };
}

/** The most lines one kind of thing gets before "and N more". */
const MOST = 4;

/** The payments that say nothing of their own: what they were for is told by another line, or isn't news. */
const SILENT: ReadonlySet<PaymentReason> = new Set(["purchase", "building", "buildingSale", "mortgage", "unmortgage", "auction", "trade", "bankruptcy"]);

/** Why money moved, as the words that follow "You paid $x" or "You received $x" (rent also says to or from whom). */
const whyIn = (game: Themed): Partial<Record<PaymentReason, { paid: string; got: string }>> => ({
  rent: { paid: "in rent", got: "in rent" },
  tax: { paid: "in tax", got: "in tax" },
  card: { paid: "for a card", got: "from a card" },
  jailFine: { paid: `for the ${wordsOf(game).jailFine}`, got: `for the ${wordsOf(game).jailFine}` },
  passedStart: { paid: `for passing ${startName(game)}`, got: `for passing ${startName(game)}` },
  landedOnStart: { paid: `for landing on ${startName(game)}`, got: `for landing on ${startName(game)}` },
  holidayPot: { paid: `to ${potName(game)}`, got: `from ${potName(game)}` },
});

/** What happened in the moves a player (`me`) didn't see, in the words of their game's theme. */
export function missedLines(moves: readonly MissedMove[], me: PlayerId): string[] {
  const game = moves.at(-1)?.after;
  if (!game) return [];
  const nameOf = (id: Account, after: GameState): string => {
    if (id === me) return "You";
    if (id === "bank") return "the bank";
    if (id === "pot") return potName(game);
    return after.players.find((p) => p.id === id)?.name ?? "Someone";
  };
  const { house, hotel, jail } = wordsOf(game);
  const reasons = whyIn(game);
  const lines: string[] = [];
  const things: string[] = [];
  const paid = new Map<string, number>();
  const got = new Map<string, number>();
  const add = (map: Map<string, number>, key: string, amount: number) => map.set(key, (map.get(key) ?? 0) + amount);

  for (const { events, after } of moves) {
    for (const event of events) {
      switch (event.type) {
        case "bought":
          things.push(`${nameOf(event.playerId, after)} bought ${tileName(game, event.tileIndex)} for ${formatMoney(event.price)}`);
          break;
        case "auctionWon":
          things.push(`${nameOf(event.playerId, after)} won the auction for ${tileName(game, event.tileIndex)} at ${formatMoney(event.price)}`);
          break;
        case "built":
          things.push(`${nameOf(event.playerId, after)} built ${event.buildings === 5 ? hotel.a : house.a} on ${tileName(game, event.tileIndex)}`);
          break;
        case "wentToJail":
          things.push(`${nameOf(event.playerId, after)} went to ${jail.place}`);
          break;
        case "wentBankrupt":
        case "playerRemoved":
          things.push(`${nameOf(event.playerId, after)} left the game`);
          break;
        case "tradeAccepted":
          things.push(
            event.from === me ? `${nameOf(event.to, after)} accepted your offer` : event.to === me ? "You accepted an offer" : `${nameOf(event.from, after)} and ${nameOf(event.to, after)} made a trade`,
          );
          break;
        case "tradeDeclined":
          if (event.from === me) things.push(`${nameOf(event.to, after)} turned your offer down`);
          break;
        case "payment": {
          // Buying, building and loans are not "money paid"; an auction's price and a trade's cash are told by the line
          // about the auction or the trade; a player leaving hands their cash to the bank.
          if (SILENT.has(event.reason)) break;
          const why = reasons[event.reason];
          if (event.to === me && event.from !== me) add(got, event.reason === "rent" ? `in rent from ${nameOf(event.from, after)}` : (why?.got ?? "from others"), event.amount);
          else if (event.from === me && event.to !== me) add(paid, event.reason === "rent" ? `in rent to ${nameOf(event.to, after)}` : (why?.paid ?? "to others"), event.amount);
          break;
        }
        default:
          break;
      }
    }
  }

  const shown = (all: string[]): string[] => (all.length > MOST ? [...all.slice(0, MOST - 1), `…and ${all.length - (MOST - 1)} more`] : all);
  lines.push(...shown(things));
  const money = (map: Map<string, number>, verb: string) => [...map].map(([why, amount]) => `You ${verb} ${formatMoney(amount)} ${why}`);
  lines.push(...shown(money(got, "received")), ...shown(money(paid, "paid")));
  return lines;
}

/**
 * What the sheet says: what was missed (`lines`), and how things are now. The game goes on while it is read, so this is asked
 * again with every change. `removeAt` is when the turn clock ends, if it is the player it waits for.
 */
export function awaySummary(lines: readonly string[], now: GameState, me: PlayerId, removeAt: number | null = null): AwaySummary {
  const name = (id: Account): string => (id === "bank" ? "the bank" : id === "pot" ? potName(now) : (now.players.find((p) => p.id === id)?.name ?? "Someone"));
  const owed = new Map<string, number>();
  for (const { from, to, amount } of now.debts) {
    const who = to === me ? `${name(from)} owes you` : from === me ? `You owe ${name(to)}` : null;
    if (who) owed.set(who, (owed.get(who) ?? 0) + amount);
  }
  const debts = [...owed].map(([who, amount]) => `${who} ${formatMoney(amount)}`);
  const offers = now.offers
    .filter((offer) => offer.to === me)
    .map((offer) => `${now.players.find((p) => p.id === offer.from)?.name ?? "Someone"} offered you a trade`);

  const current = now.players[now.currentPlayerIndex];
  const mine = current?.id === me && now.status === "playing";
  const text = now.status === "finished" ? "The game is over" : mine ? "It is your turn" : `It is ${current?.name ?? "someone"}’s turn`;
  return { lines, debts, offers, turn: { mine, text, until: mine ? removeAt : null } };
}
