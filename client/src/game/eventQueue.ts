/**
 * Pure helpers for playing events back on screen.
 *
 * `applyAction` returns the final state at once. The screen keeps a "view"
 * (a GameState as the players currently see it) and applies the events to it
 * one by one, so pieces, cash and owners change in step with the animation.
 * These helpers only copy what each event says happened: they make no rule
 * decisions. When playback ends, the view is replaced with the engine's state.
 */
import { BOARD_SIZE, CARDS, JAIL_INDEX, clonePlain, openKickVote, type Account, type GameEvent, type GameState } from "@game/shared";

/** The view after one event. Doesn't change `view`. */
export function applyEventToView(view: GameState, event: GameEvent): GameState {
  const next = clonePlain(view);
  const player = (id: string) => next.players.find((p) => p.id === id);

  switch (event.type) {
    case "turnStarted": {
      const index = next.players.findIndex((p) => p.id === event.playerId);
      if (index >= 0) next.currentPlayerIndex = index;
      next.turn.number = event.turnNumber;
      break;
    }
    case "diceRolled":
      next.turn.lastRoll = event.dice;
      break;
    case "moved": {
      const p = player(event.playerId);
      if (p) p.position = event.to;
      break;
    }
    case "payment": {
      changeBalance(next, event.from, -event.amount);
      changeBalance(next, event.to, event.amount);
      // A payment of a debt takes it off the oldest one the payer has.
      const debt = event.debt && next.debts.find((d) => d.from === event.from);
      if (debt) {
        debt.amount -= event.amount;
        if (debt.amount <= 0) next.debts.splice(next.debts.indexOf(debt), 1);
      }
      break;
    }
    case "debtOwed": {
      const { type: _type, ...debt } = event;
      next.debts.push(debt);
      break;
    }
    case "bought":
    case "auctionWon": {
      const property = next.properties[event.tileIndex];
      if (property) property.owner = event.playerId;
      break;
    }
    case "tradeOffered":
    case "tradeCountered": {
      if (event.type === "tradeCountered") next.offers = next.offers.filter((o) => o.id !== event.replaces);
      const { offerId: id, from, to, give, get } = event;
      next.offers.push(clonePlain({ id, from, to, give, get }));
      next.nextOfferId = id + 1;
      break;
    }
    case "tradeDeclined":
    case "tradeCancelled":
      next.offers = next.offers.filter((o) => o.id !== event.offerId);
      break;
    case "tradeAccepted": {
      next.offers = next.offers.filter((o) => o.id !== event.offerId);
      // Tiles change owner; the first jail cards held change hands (the cash follows as payments).
      for (const index of event.give.tiles) if (next.properties[index]) next.properties[index].owner = event.to;
      for (const index of event.get.tiles) if (next.properties[index]) next.properties[index].owner = event.from;
      const from = player(event.from);
      const to = player(event.to);
      if (from && to) {
        const fromCards = from.jailCards.splice(0, event.give.jailCards);
        const toCards = to.jailCards.splice(0, event.get.jailCards);
        from.jailCards.push(...toCards);
        to.jailCards.push(...fromCards);
      }
      break;
    }
    case "built":
    case "soldBuilding": {
      const property = next.properties[event.tileIndex];
      if (property) property.buildings = event.buildings;
      break;
    }
    case "mortgaged":
    case "unmortgaged": {
      const property = next.properties[event.tileIndex];
      if (property) property.mortgaged = event.type === "mortgaged";
      break;
    }
    case "wentToJail": {
      const p = player(event.playerId);
      if (p) {
        p.position = JAIL_INDEX;
        p.inJail = true;
        p.jailTurns = 0;
      }
      break;
    }
    case "stayedInJail": {
      const p = player(event.playerId);
      if (p) p.jailTurns = event.failedRolls;
      break;
    }
    case "leftJail": {
      const p = player(event.playerId);
      if (p) {
        p.inJail = false;
        p.jailTurns = 0;
        if (event.how === "usedCard") p.jailCards.shift();
      }
      break;
    }
    case "drewCard": {
      // A "get out of jail" card is kept until it is used.
      const p = player(event.playerId);
      if (p && CARDS[event.deck][event.cardId]?.effect.kind === "jailCard") p.jailCards.push(event.deck);
      break;
    }
    case "wentBankrupt":
    case "playerRemoved": {
      // Removed by the server online: as a bankruptcy to the bank.
      const creditorId = event.type === "wentBankrupt" ? event.creditorId : null;
      const p = player(event.playerId);
      if (p) Object.assign(p, { bankrupt: true, jailCards: [], inJail: false, jailTurns: 0, onHoliday: false });
      if (p && event.type === "playerRemoved") p.removed = event.reason;
      for (const index of event.tiles) {
        const property = next.properties[index];
        if (!property) continue;
        property.owner = creditorId;
        if (!creditorId) Object.assign(property, { buildings: 0, mortgaged: false });
      }
      next.debts = next.debts.filter((d) => d.from !== event.playerId && d.to !== event.playerId);
      next.outOrder.push(event.playerId);
      // The vote on them ends with them; a vote of theirs on someone else stops counting.
      if (next.kick?.playerId === event.playerId) next.kick = null;
      else if (next.kick) next.kick.votes = next.kick.votes.filter((id) => id !== event.playerId);
      break;
    }
    case "kickOpened":
      next.kick = { playerId: event.playerId, turn: next.turn.number, votes: [] };
      break;
    case "kickClosed":
      next.kick = null;
      break;
    case "kickVoted":
      if (next.kick?.playerId === event.targetId) next.kick.votes.push(event.voterId);
      break;
    case "gameOver": {
      next.status = "finished";
      next.winnerId = event.winnerId;
      // The winner is left as the current player.
      const index = next.players.findIndex((p) => p.id === event.winnerId);
      if (index >= 0) next.currentPlayerIndex = index;
      break;
    }
    case "wentOnHoliday":
    case "turnSkipped": {
      const p = player(event.playerId);
      if (p) p.onHoliday = event.type === "wentOnHoliday" && event.missesNextTurn;
      break;
    }
    case "declined":
    case "auctionStarted":
    case "bidPlaced":
    case "auctionUnsold":
    case "rentWaived":
    case "onlyBotsLeft":
      break;
  }
  return next;
}

function changeBalance(view: GameState, account: Account, amount: number): void {
  if (account === "bank") return;
  if (account === "pot") {
    view.holidayPot += amount;
    return;
  }
  const p = view.players.find((pl) => pl.id === account);
  if (p) p.cash += amount;
}

/** The view with one player standing on `position` (used for each hop of a move). */
export function withPosition(view: GameState, playerId: string, position: number): GameState {
  return { ...view, players: view.players.map((p) => (p.id === playerId ? { ...p, position } : p)) };
}

/**
 * The tiles a piece passes through, one per hop, ending on the destination.
 * Negative `steps` go backwards.
 */
export function hopPath(from: number, steps: number): number[] {
  const direction = Math.sign(steps);
  const path: number[] = [];
  for (let i = 1; i <= Math.abs(steps); i++) {
    path.push((((from + direction * i) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE);
  }
  return path;
}

/**
 * Differences between the view after playback and the engine's state, in the
 * fields events are meant to drive. Anything listed means an event is missing.
 */
export function viewDifferences(view: GameState, truth: GameState): string[] {
  const diffs: string[] = [];
  const note = (what: string, seen: unknown, real: unknown) => {
    if (seen !== real) diffs.push(`${what}: view ${String(seen)}, engine ${String(real)}`);
  };

  note("status", view.status, truth.status);
  note("winner", view.winnerId, truth.winnerId);
  note("out order", view.outOrder.join(), truth.outOrder.join());
  note("current player", view.currentPlayerIndex, truth.currentPlayerIndex);
  note("Holiday pot", view.holidayPot, truth.holidayPot);
  note("waiting offers", JSON.stringify(view.offers), JSON.stringify(truth.offers));
  note("debts", JSON.stringify(view.debts), JSON.stringify(truth.debts));
  note("kick vote", JSON.stringify(openKickVote(view)), JSON.stringify(openKickVote(truth)));
  for (const real of truth.players) {
    const seen = view.players.find((p) => p.id === real.id);
    if (!seen) {
      diffs.push(`player ${real.name} missing from the view`);
      continue;
    }
    note(`${real.name} position`, seen.position, real.position);
    note(`${real.name} cash`, seen.cash, real.cash);
    note(`${real.name} bankrupt`, seen.bankrupt, real.bankrupt);
    note(`${real.name} in jail`, seen.inJail, real.inJail);
    note(`${real.name} jail turns`, seen.jailTurns, real.jailTurns);
    // Saved before 3.7, players have no onHoliday: read it as false.
    note(`${real.name} on holiday`, seen.onHoliday ?? false, real.onHoliday ?? false);
    note(`${real.name} jail cards`, seen.jailCards.join(), real.jailCards.join());
  }
  for (const [index, real] of Object.entries(truth.properties)) {
    note(`owner of tile ${index}`, view.properties[Number(index)]?.owner, real.owner);
    note(`buildings on tile ${index}`, view.properties[Number(index)]?.buildings, real.buildings);
    note(`mortgage on tile ${index}`, view.properties[Number(index)]?.mortgaged, real.mortgaged);
  }
  return diffs;
}
