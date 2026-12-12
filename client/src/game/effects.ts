/**
 * What an event looks like on screen, beyond the change it makes: money flying
 * from the payer to the receiver, and a short effect on a tile that is bought,
 * built on, mortgaged or drawn from. Pure: `usePlayback` shows each effect for
 * EFFECT_MS as it plays the event, so nothing replays after a refresh.
 */
import type { Account, GameEvent, GameState } from "@game/shared";

/** How long an effect stays on screen. The animations in effects.css fit inside it. */
export const EFFECT_MS = 1200;

export type TileEffectKind = "bought" | "built" | "sold" | "mortgaged" | "unmortgaged" | "drew";

export interface MoneyEffect {
  kind: "money";
  from: Account;
  to: Account;
  amount: number;
}

export interface TileEffect {
  kind: "tile";
  tileIndex: number;
  how: TileEffectKind;
}

export type EffectSpec = MoneyEffect | TileEffect;
/** An effect on screen: the id restarts its animation when the same thing happens again. */
export type Effect = EffectSpec & { id: number };

const tile = (tileIndex: number, how: TileEffectKind): TileEffect => ({ kind: "tile", tileIndex, how });

/** The effects of one event. `view` is the game as shown just before it. */
export function effectsOf(event: GameEvent, view: GameState): EffectSpec[] {
  switch (event.type) {
    case "payment":
      return event.amount > 0 ? [{ kind: "money", from: event.from, to: event.to, amount: event.amount }] : [];
    case "bought":
    case "auctionWon":
      return [tile(event.tileIndex, "bought")];
    case "tradeAccepted":
      return [...event.give.tiles, ...event.get.tiles].map((index) => tile(index, "bought"));
    case "wentBankrupt":
      // Property that goes to another player changes hands; to the bank, it just becomes unowned.
      return event.creditorId ? event.tiles.map((index) => tile(index, "bought")) : [];
    case "built":
      return [tile(event.tileIndex, "built")];
    case "soldBuilding":
      return [tile(event.tileIndex, "sold")];
    case "mortgaged":
      return [tile(event.tileIndex, "mortgaged")];
    case "unmortgaged":
      return [tile(event.tileIndex, "unmortgaged")];
    case "drewCard": {
      const player = view.players.find((p) => p.id === event.playerId);
      return player ? [tile(player.position, "drew")] : [];
    }
    default:
      return [];
  }
}
