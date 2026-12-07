import type { GameEvent } from "../actions.js";
import { CARDS, type CardDeck, type CardEffect } from "../cards.js";
import { othersInTurnOrder } from "../selectors.js";
import type { GameState, Player } from "../types.js";
import { sendToJail } from "./jail.js";
import { payFee, transfer } from "./money.js";
import { moveBack, moveForwardTo } from "./move.js";

/** Resolves landing on the tile a card moved the player to. Passed in to avoid an import cycle. */
type Land = (draft: GameState, player: Player) => GameEvent[];

/**
 * Draw the top card of a deck and apply it. The card goes to the bottom of the
 * deck, except a jail card, which the player keeps. Changes `draft` in place.
 */
export function drawCard(draft: GameState, player: Player, deck: CardDeck, land: Land): GameEvent[] {
  const cardId = draft.decks[deck].shift();
  // A deck can't run out: drawn cards go back, and only its one jail card can be held.
  if (cardId === undefined) return [];
  const card = CARDS[deck][cardId]!;
  if (card.effect.kind !== "jailCard") draft.decks[deck].push(cardId);

  return [
    { type: "drewCard", playerId: player.id, deck, cardId },
    ...applyCard(draft, player, deck, card.effect, land),
  ];
}

function applyCard(draft: GameState, player: Player, deck: CardDeck, effect: CardEffect, land: Land): GameEvent[] {
  // In turn order after the player: a payer who runs short pays the first ones first.
  const others = () => othersInTurnOrder(draft, player.id);

  switch (effect.kind) {
    case "gain":
      return transfer(draft, "bank", player.id, effect.amount, "card");
    case "pay":
      return payFee(draft, player, effect.amount, "card");
    case "moveTo":
      return [...moveForwardTo(draft, player, effect.tileIndex), ...land(draft, player)];
    case "moveBack":
      return [...moveBack(player, effect.steps), ...land(draft, player)];
    case "goToJail":
      return sendToJail(draft, player, "card");
    case "jailCard":
      player.jailCards.push(deck);
      return [];
    case "collectFromEach":
      return others().flatMap((other) => transfer(draft, other.id, player.id, effect.amount, "card"));
    case "payEach":
      return others().flatMap((other) => transfer(draft, player.id, other.id, effect.amount, "card"));
    case "repairs": {
      let cost = 0;
      for (const property of Object.values(draft.properties)) {
        if (property.owner !== player.id) continue;
        cost += property.buildings === 5 ? effect.perHotel : property.buildings * effect.perHouse;
      }
      return payFee(draft, player, cost, "card");
    }
  }
}
