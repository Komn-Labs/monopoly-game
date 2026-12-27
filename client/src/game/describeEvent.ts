/** Turns engine events into sentences for the game log. */
import {
  BOARD,
  CARDS,
  DECK_NAMES,
  HOTEL,
  JAIL_FINE,
  MAX_JAIL_ROLLS,
  type Account,
  type GameEvent,
  type GameState,
  type PlayerId,
  type TradeSide,
} from "@game/shared";
import { formatMoney as money } from "./format.js";

export interface EventDescription {
  text: string;
  /** The player the entry is about, for its colour dot. */
  playerId: PlayerId | null;
}

/**
 * A sentence for the log, or null for events another event already describes
 * (a purchase's payment is told by "bought", an auction's by "auctionWon", a building's by "built" or
 * "soldBuilding", a mortgage's by "mortgaged" or "unmortgaged"). `state`
 * supplies player names.
 */
export function describeEvent(event: GameEvent, state: Pick<GameState, "players">): EventDescription | null {
  const name = (id: PlayerId) => state.players.find((p) => p.id === id)?.name ?? "Someone";
  const tile = (index: number) => BOARD[index]?.name ?? `tile ${index}`;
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
        return about(event.from, `${name(event.from)} paid ${accountName(event.to, name)} ${money(event.amount)} that was owed`);
      }
      return describePayment(event, name, tile);
    case "debtOwed":
      return about(event.from, `${name(event.from)} can't pay it all and owes ${accountName(event.to, name)} ${money(event.amount)}`);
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
        `${name(event.from)} offers ${name(event.to)} a trade: ${sideText(event.give, tile)} for ${sideText(event.get, tile)}`,
      );
    case "tradeCountered":
      return about(
        event.from,
        `${name(event.from)} answers with an offer of their own: ${sideText(event.give, tile)} for ${sideText(event.get, tile)}`,
      );
    case "tradeAccepted":
      return about(
        event.to,
        `${name(event.to)} accepted: ${name(event.from)} gave ${sideText(event.give, tile)} and got ${sideText(event.get, tile)}`,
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
      const what = buildings === HOTEL ? "a hotel" : "a house";
      const count = buildings > 1 && buildings < HOTEL ? ` (${buildings} houses now)` : "";
      return about(
        event.playerId,
        `${name(event.playerId)} built ${what} on ${tile(event.tileIndex)} for ${money(event.cost)}${count}`,
      );
    }
    case "soldBuilding": {
      const { buildings } = event;
      const what = buildings === HOTEL - 1 ? "the hotel" : "a house";
      const left = buildings === 0 ? "no houses left" : `${buildings} house${buildings === 1 ? "" : "s"} left`;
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
          : `No rent on ${tile(event.tileIndex)}: ${name(event.ownerId)} is in jail`,
      );
    case "drewCard": {
      const card = CARDS[event.deck][event.cardId];
      return about(event.playerId, `${name(event.playerId)} drew a ${DECK_NAMES[event.deck]} card: "${card?.text ?? "?"}"`);
    }
    case "wentToJail": {
      const who = name(event.playerId);
      const why = {
        threeDoubles: `${who} rolled three doubles in a row and went to jail`,
        goToJailTile: `${who} was sent to jail`,
        card: `${who} went to jail`,
      };
      return about(event.playerId, why[event.reason]);
    }
    case "stayedInJail":
      return about(
        event.playerId,
        event.failedRolls < MAX_JAIL_ROLLS
          ? `${name(event.playerId)} didn't roll doubles and stays in jail (attempt ${event.failedRolls} of ${MAX_JAIL_ROLLS})`
          : `${name(event.playerId)} stays in jail until the ${money(JAIL_FINE)} fine is paid`,
      );
    case "leftJail": {
      const who = name(event.playerId);
      const how = {
        rolledDoubles: `${who} rolled doubles and is out of jail`,
        paidFine: `${who} is out of jail`,
        usedCard: `${who} used a get out of jail card and is out of jail`,
        thirdFailedRoll: `${who} paid after a third failed roll and is out of jail`,
      };
      return about(event.playerId, how[event.how]);
    }
    case "wentOnHoliday":
      return about(
        event.playerId,
        event.missesNextTurn
          ? `${name(event.playerId)} is on holiday and misses their next turn`
          : `${name(event.playerId)} reached Holiday on doubles: no extra roll, but no turn missed`,
      );
    case "turnSkipped":
      return about(event.playerId, `${name(event.playerId)}'s turn is skipped: back from holiday`);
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
export function accountName(account: Account, name: (id: PlayerId) => string): string {
  return account === "bank" ? "the bank" : account === "pot" ? "the Holiday pot" : name(account);
}

/** What one side of a trade hands over: "Mudbrook, Clayton Row and $30", or "nothing". */
export function sideText(side: TradeSide, tile: (index: number) => string): string {
  const parts = [
    ...side.tiles.map(tile),
    ...(side.cash > 0 ? [money(side.cash)] : []),
    ...(side.jailCards > 0 ? [side.jailCards === 1 ? "a jail card" : `${side.jailCards} jail cards`] : []),
  ];
  if (parts.length === 0) return "nothing";
  return parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

function describePayment(
  event: Extract<GameEvent, { type: "payment" }>,
  name: (id: PlayerId) => string,
  tile: (index: number) => string,
): EventDescription | null {
  const { from, to, amount, reason, tileIndex } = event;
  const isPlayer = (account: Account) => account !== "bank" && account !== "pot";
  const payer = isPlayer(from) ? from : null;
  const payee = isPlayer(to) ? to : null;
  const intoPot = to === "pot" ? " into the Holiday pot" : "";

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
      return { text: `${name(to)} passed Start and collected ${money(amount)}`, playerId: payee };
    case "landedOnStart":
      return { text: `${name(to)} landed right on Start and collected ${money(amount)}`, playerId: payee };
    case "rent":
      return {
        text: `${name(from)} paid ${money(amount)} rent to ${name(to)}${tileIndex !== undefined ? ` for ${tile(tileIndex)}` : ""}`,
        playerId: payer,
      };
    case "tax":
      return {
        text: `${name(from)} paid ${money(amount)}${tileIndex !== undefined ? ` ${tile(tileIndex)}` : " tax"}${intoPot}`,
        playerId: payer,
      };
    case "jailFine":
      return { text: `${name(from)} paid the ${money(amount)} jail fine${intoPot}`, playerId: payer };
    case "holidayPot":
      return { text: `${name(to)} collected ${money(amount)} from the Holiday pot`, playerId: payee };
    case "card":
      if (payer && payee) return { text: `${name(from)} paid ${name(to)} ${money(amount)}`, playerId: payer };
      if (payee) return { text: `${name(to)} collected ${money(amount)}`, playerId: payee };
      return { text: `${name(from)} paid ${money(amount)}${intoPot}`, playerId: payer };
  }
}
