/** Every amount on Model city's 28 property cards is what the engine really charges or pays. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BOARD, applyAction, createGame, isOwnable, plainTileName, rentQuote, type GameAction, type GameEvent, type GameState, type OwnableTile } from "@game/shared";
import { formatMoney } from "../game/format.js";
import { LookOf } from "../themes/ThemeRoot.js";
import { PlaceCard } from "./PlaceCard.js";
import { currentRentRow } from "./tileInfo.js";

const start = createGame({ players: ["ann", "bob"].map((id, i) => ({ id, name: id, color: `#${i}${i}${i}` })), seed: "amounts" });
const places = BOARD.filter(isOwnable);

/** The lines of the card as it is in `state`, and the one charged now. */
function card(state: GameState, tile: OwnableTile): { lines: Map<string, string>; now: string | undefined } {
  const html = renderToStaticMarkup(
    <LookOf theme="city">
      <PlaceCard tile={tile} settings={state.settings} currentRow={currentRentRow(state, tile)} mortgaged={false} />
    </LookOf>,
  );
  const rows = [...html.matchAll(/<div([^>]*)><dt>(.*?)<\/dt><dd>(.*?)<\/dd><\/div>/g)];
  return { lines: new Map(rows.map(([, , label, value]) => [label!, value!])), now: rows.find(([, attributes]) => attributes!.includes("aria-current"))?.[3] };
}

/** Ann owns `count` of the tile's kind or set, this one first, each with `buildings`. */
function owning(tile: OwnableTile, count: number, buildings = 0): GameState {
  const kin = places.filter((t) => t.type === tile.type && (t.type !== "property" || tile.type !== "property" || t.group === tile.group));
  const owned = [tile, ...kin.filter((t) => t !== tile)].slice(0, count);
  return {
    ...start,
    turn: { ...start.turn, lastRoll: [3, 4] },
    properties: { ...start.properties, ...Object.fromEntries(owned.map((t) => [t.index, { owner: "ann", buildings, mortgaged: false }])) },
  };
}

/** The event an action of Ann's makes. */
function done<T extends GameEvent["type"]>(state: GameState, action: GameAction, type: T): Extract<GameEvent, { type: T }> {
  const result = applyAction(state, "ann", action);
  if (!result.ok) throw new Error(result.reason);
  return result.events.find((event): event is Extract<GameEvent, { type: T }> => event.type === type)!;
}

const setSize = (tile: OwnableTile) => places.filter((t) => t.type === "property" && tile.type === "property" && t.group === tile.group).length;

it("there are 28 cards", () => expect(places).toHaveLength(28));

describe.each(places.map((tile) => [plainTileName(tile.index), tile] as const))("%s", (_name, tile) => {
  it("shows the price and the mortgage value the bank uses", () => {
    const landed: GameState = { ...start, turn: { ...start.turn, stage: { type: "awaitingBuyDecision", tileIndex: tile.index } } };
    const { lines } = card(landed, tile);
    expect(lines.get("Price")).toBe(formatMoney(done(landed, { type: "buy" }, "bought").price));
    expect(lines.get("Mortgage value")).toBe(formatMoney(done(owning(tile, 1), { type: "mortgage", tileIndex: tile.index }, "mortgaged").amount));
  });

  if (tile.type === "property") {
    it("marks the rent charged now, alone, with the whole set, and with every building", () => {
      const all = setSize(tile);
      const situations = [owning(tile, 1), owning(tile, all), ...[1, 2, 3, 4, 5].map((buildings) => owning(tile, all, buildings))];
      for (const state of situations) expect(card(state, tile).now).toBe(formatMoney(rentQuote(state, tile)!.amount));
      const { lines } = card(start, tile);
      expect(lines.get("Each house or hotel")).toBe(formatMoney(done(owning(tile, all), { type: "build", tileIndex: tile.index }, "built").cost));
    });
  } else {
    it("marks the rent charged now for each one its owner has", () => {
      for (let count = 1; count <= (tile.type === "station" ? 4 : 2); count++) {
        const state = owning(tile, count);
        const quote = rentQuote(state, tile)!;
        // A utility's card says how many times the dice, 7 here.
        const shown = card(state, tile).now!.replace(/^(\d+) × the dice$/, (_all, times) => formatMoney(Number(times) * 7));
        expect(shown).toBe(formatMoney(quote.amount));
      }
    });
  }
});
