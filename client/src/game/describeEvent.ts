/** Turns engine events into sentences for the game log. */
import {
  BOARD,
  HOLIDAY_INDEX,
  HOTEL,
  JAIL_FINE,
  MAX_JAIL_ROLLS,
  cardText,
  counted,
  deckName,
  formatMoney,
  tileName,
  wordsOf,
  type Account,
  type GameEvent,
  type GameState,
  type PlayerId,
  type Themed,
  type TradeSide,
} from "@game/shared";
import { potName, startName } from "./words.js";

export interface EventDescription {
  text: string;
  /** The player the entry is about, for its colour dot. */
  playerId: PlayerId | null;
}

/**
 * A sentence for the log, or null for events another event already describes
 * (a purchase's payment is told by "bought", an auction's by "auctionWon", a building's by "built" or
 * "soldBuilding", a mortgage's by "mortgaged" or "unmortgaged"). `state`
 * supplies player names and the words of the game's theme.
 */
export function describeEvent(event: GameEvent, state: Pick<GameState, "players" | "settings">): EventDescription | null {
  const name = (id: PlayerId) => state.players.find((p) => p.id === id)?.name ?? "Someone";
  const tile = (index: number) => tileName(state, index);
  const money = (amount: number) => formatMoney(amount, state);
  const { house, hotel, fine, jail, jailCard, holiday } = wordsOf(state);
  const about = (playerId: PlayerId, text: string): EventDescription => ({ text, playerId });

  switch (event.type) {
    case "turnStarted":
      return about(event.playerId, `${name(event.playerId)}'s turn`);
    case "diceRolled": {
      const [a, b] = event.dice;
      return about(event.playerId, `${name(event.playerId)} rolled ${a} + ${b}${event.doubles ? " (doubles!)" : ""}`);
    }
    case "moved":
      return about(
        event.playerId,
        event.steps < 0
          ? `${name(event.playerId)} moved back ${-event.steps} to ${tile(event.to)}`
          : `${name(event.playerId)} moved to ${tile(event.to)}`,
      );
    case "payment":
      if (event.debt && event.from !== "bank" && event.from !== "pot") {
        return about(event.from, `${name(event.from)} paid ${accountName(event.to, name, state)} ${money(event.amount)} that was owed`);
      }
      return describePayment(event, name, state);
    case "debtOwed":
      return about(event.from, `${name(event.from)} can't pay it all and owes ${accountName(event.to, name, state)} ${money(event.amount)}`);
    case "bought":
      return about(event.playerId, `${name(event.playerId)} bought ${tile(event.tileIndex)} for ${money(event.price)}`);
    case "declined":
      return about(event.playerId, `${name(event.playerId)} didn't buy ${tile(event.tileIndex)}`);
    case "auctionStarted":
      return { text: `${tile(event.tileIndex)} goes up for auction`, playerId: null };
    case "bidPlaced":
      return about(event.playerId, `${name(event.playerId)} bid ${money(event.amount)} for ${tile(event.tileIndex)}`);
    case "auctionWon":
      return about(
        event.playerId,
        `${name(event.playerId)} won ${tile(event.tileIndex)} at auction for ${money(event.price)}`,
      );
    case "auctionUnsold":
      return { text: `Nobody bid: ${tile(event.tileIndex)} stays with the bank`, playerId: null };
    case "tradeOffered":
      return about(
        event.from,
        `${name(event.from)} offers ${name(event.to)} a trade: ${sideText(event.give, state)} for ${sideText(event.get, state)}`,
      );
    case "tradeCountered":
      return about(
        event.from,
        `${name(event.from)} answers with an offer of their own: ${sideText(event.give, state)} for ${sideText(event.get, state)}`,
      );
    case "tradeAccepted":
      return about(
        event.to,
        `${name(event.to)} accepted: ${name(event.from)} gave ${sideText(event.give, state)} and got ${sideText(event.get, state)}`,
      );
    case "tradeDeclined":
      return about(event.to, `${name(event.to)} turned down ${name(event.from)}'s offer`);
    case "tradeCancelled":
      return about(
        event.from,
        event.reason
          ? `${name(event.from)}'s offer to ${name(event.to)} was cancelled: ${event.reason}`
          : `${name(event.from)} withdrew the offer to ${name(event.to)}`,
      );
    case "built": {
      const { buildings } = event;
      const what = buildings === HOTEL ? hotel.a : house.a;
      const count = buildings > 1 && buildings < HOTEL ? ` (${counted(buildings, house)} now)` : "";
      return about(
        event.playerId,
        `${name(event.playerId)} built ${what} on ${tile(event.tileIndex)} for ${money(event.cost)}${count}`,
      );
    }
    case "soldBuilding": {
      const { buildings } = event;
      const what = buildings === HOTEL - 1 ? `the ${hotel.one}` : house.a;
      const left = buildings === 0 ? `no ${house.many} left` : `${counted(buildings, house)} left`;
      return about(
        event.playerId,
        `${name(event.playerId)} sold ${what} on ${tile(event.tileIndex)} for ${money(event.amount)} (${left})`,
      );
    }
    case "mortgaged":
      return about(
        event.playerId,
        `${name(event.playerId)} mortgaged ${tile(event.tileIndex)} for ${money(event.amount)}`,
      );
    case "unmortgaged":
      return about(
        event.playerId,
        `${name(event.playerId)} paid ${money(event.cost)} to unmortgage ${tile(event.tileIndex)}`,
      );
    case "rentWaived":
      return about(
        event.playerId,
        event.reason === "mortgaged"
          ? `No rent on ${tile(event.tileIndex)}: it's mortgaged`
          : `No rent on ${tile(event.tileIndex)}: ${name(event.ownerId)} is in ${jail.place}`,
      );
    case "drewCard": {
      return about(event.playerId, `${name(event.playerId)} drew a ${deckName(state, event.deck)} card: "${cardText(state, event.deck, event.cardId)}"`);
    }
    case "wentToJail": {
      const who = name(event.playerId);
      const why = {
        threeDoubles: `${who} rolled three doubles in a row and went to ${jail.place}`,
        goToJailTile: `${who} was sent to ${jail.place}`,
        card: `${who} went to ${jail.place}`,
      };
      return about(event.playerId, why[event.reason]);
    }
    case "stayedInJail":
      return about(
        event.playerId,
        event.failedRolls < MAX_JAIL_ROLLS
          ? `${name(event.playerId)} didn't roll doubles and stays in ${jail.place} (attempt ${event.failedRolls} of ${MAX_JAIL_ROLLS})`
          : `${name(event.playerId)} stays in ${jail.place} until the ${money(JAIL_FINE)} ${fine} is paid`,
      );
    case "leftJail": {
      const who = name(event.playerId);
      const how = {
        rolledDoubles: `${who} rolled doubles and is out of ${jail.place}`,
        paidFine: `${who} is out of ${jail.place}`,
        usedCard: `${who} used ${jailCard.full.a} and is out of ${jail.place}`,
        thirdFailedRoll: `${who} paid after a third failed roll and is out of ${jail.place}`,
      };
      return about(event.playerId, how[event.how]);
    }
    case "wentOnHoliday":
      return about(
        event.playerId,
        event.missesNextTurn
          ? `${name(event.playerId)} is on ${holiday} and misses their next turn`
          : `${name(event.playerId)} reached ${tile(HOLIDAY_INDEX)} on doubles: no extra roll, but no turn missed`,
      );
    case "turnSkipped":
      return about(event.playerId, `${name(event.playerId)}'s turn is skipped: back from ${holiday}`);
    case "turnLimitReached":
      return { text: `The game reached its turn limit after ${event.turns} turns: the richest player wins`, playerId: null };
    case "onlyBotsLeft":
      return { text: "Only computer players are left: the game ends and the richest wins", playerId: null };
    case "gameOver":
      return about(event.winnerId, `${name(event.winnerId)} wins the game!`);
    case "wentBankrupt": {
      const count = event.tiles.length;
      const what = count === 1 ? "1 property" : `${count} properties`;
      const where =
        count === 0
          ? ""
          : event.creditorId
            ? `: ${name(event.creditorId)} gets ${what}`
            : `: ${what} ${count === 1 ? "goes" : "go"} back to the bank`;
      return about(event.playerId, `${name(event.playerId)} went bankrupt${where}`);
    }
    case "playerRemoved": {
      const why = {
        left: "left the game",
        disconnected: "was removed: not back in time after losing the connection",
        idle: "was removed: didn't play in time",
        kicked: "was kicked: all the other players agreed",
      }[event.reason];
      const count = event.tiles.length;
      const what = count === 0 ? "" : `; ${count === 1 ? "1 property goes" : `${count} properties go`} back to the bank`;
      return about(event.playerId, `${name(event.playerId)} ${why}${what}`);
    }
    case "kickOpened":
      return about(event.playerId, `${name(event.playerId)} hasn't played for a while: the others can vote to kick them`);
    case "kickClosed":
      return about(event.playerId, `${name(event.playerId)} played: no one is kicked`);
    case "kickVoted":
      return about(event.voterId, `${name(event.voterId)} voted to kick ${name(event.targetId)} (${event.votes} of ${event.needed})`);
  }
}

/** Who money goes to, in a sentence: a player's name, "the bank" or "the Holiday pot". */
function accountName(account: Account, name: (id: PlayerId) => string, game: Themed): string {
  return account === "bank" ? "the bank" : account === "pot" ? potName(game) : name(account);
}

/** What one side of a trade hands over: "Mudbrook, Clayton Row and $30", or "nothing". */
export function sideText(side: TradeSide, game: Themed): string {
  const { jailCard } = wordsOf(game);
  const parts = [
    ...side.tiles.map((index) => tileName(game, index)),
    ...(side.cash > 0 ? [formatMoney(side.cash, game)] : []),
    ...(side.jailCards > 0 ? [side.jailCards === 1 ? jailCard.a : counted(side.jailCards, jailCard)] : []),
  ];
  if (parts.length === 0) return "nothing";
  return parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

function describePayment(
  event: Extract<GameEvent, { type: "payment" }>,
  name: (id: PlayerId) => string,
  game: Themed,
): EventDescription | null {
  const tile = (index: number) => tileName(game, index);
  const money = (sum: number) => formatMoney(sum, game);
  const { from, to, amount, reason, tileIndex } = event;
  const isPlayer = (account: Account) => account !== "bank" && account !== "pot";
  const payer = isPlayer(from) ? from : null;
  const payee = isPlayer(to) ? to : null;
  const intoPot = to === "pot" ? ` into ${potName(game)}` : "";

  switch (reason) {
    case "purchase":
    case "auction":
    case "trade":
    case "building":
    case "buildingSale":
    case "mortgage":
    case "unmortgage":
    case "bankruptcy":
      return null;
    case "passedStart":
      return { text: `${name(to)} passed ${startName(game)} and collected ${money(amount)}`, playerId: payee };
    case "landedOnStart":
      return { text: `${name(to)} landed right on ${startName(game)} and collected ${money(amount)}`, playerId: payee };
    case "rent":
      return {
        text: `${name(from)} paid ${money(amount)} rent to ${name(to)}${tileIndex !== undefined ? ` for ${tile(tileIndex)}` : ""}`,
        playerId: payer,
      };
    case "tax":
      return {
        text: `${name(from)} paid ${money(amount)} ${taxPaid(game, tileIndex)}${intoPot}`,
        playerId: payer,
      };
    case "jailFine":
      return { text: `${name(from)} paid the ${money(amount)} ${wordsOf(game).jailFine}${intoPot}`, playerId: payer };
    case "holidayPot":
      return { text: `${name(to)} collected ${money(amount)} from ${potName(game)}`, playerId: payee };
    case "card":
      if (payer && payee) return { text: `${name(from)} paid ${name(to)} ${money(amount)}`, playerId: payer };
      if (payee) return { text: `${name(to)} collected ${money(amount)}`, playerId: payee };
      return { text: `${name(from)} paid ${money(amount)}${intoPot}`, playerId: payer };
  }
}

/** What follows "paid $100" for a tax: the tile's own words for it. */
function taxPaid(game: Themed, tileIndex: number | undefined): string {
  const tile = tileIndex === undefined ? undefined : BOARD[tileIndex];
  return tile?.type === "tax" ? wordsOf(game).taxPaid[tile.percent !== undefined ? "income" : "luxury"] : "tax";
}
