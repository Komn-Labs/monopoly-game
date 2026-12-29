/**
 * The facts printed on a tile card (rent table, house cost) and in the tile
 * details (owner, why no rent), from the board data and the game state.
 * Pure, so it can be tested. Amounts and reasons come from the engine (`rentQuote`,
 * `actionRejection`); this file only words them.
 */
import {
  HOTEL,
  JAIL_FINE,
  LAND_ON_START_BONUS,
  MAX_JAIL_ROLLS,
  PASS_START_BONUS,
  STATION_RENT,
  UTILITY_MULTIPLIER,
  counted,
  deckName,
  formatMoney,
  getPlayer,
  rentQuote,
  wordsOf,
  type GameSettings,
  type GameState,
  type OwnableTile,
  type Tile,
} from "@game/shared";
import { potName, startName } from "../game/words.js";

export interface InfoRow {
  label: string;
  value: string;
  /** A player's colour, for a dot before the value. */
  color?: string;
}

/**
 * Who owns the tile, and why no rent is charged when that is so. Everything
 * else (rent now, buildings, mortgage value) shows in the rent table's
 * highlighted row and the build and mortgage buttons.
 */
export function tileFacts(view: GameState, tile: OwnableTile): InfoRow[] {
  const property = view.properties[tile.index];
  const owner = property?.owner ? getPlayer(view, property.owner) : undefined;
  if (!property || !owner) return [{ label: "Owner", value: "Nobody: for sale" }];

  const rows: InfoRow[] = [{ label: "Owner", value: owner.name, color: owner.color }];
  const quote = rentQuote(view, tile);
  if (quote?.type === "waived") {
    rows.push({
      label: "Rent now",
      value: quote.reason === "mortgaged" ? "None: it's mortgaged" : `None while ${owner.name} is in ${wordsOf(view).jail.place}`,
    });
  }
  return rows;
}

/** What a tile that can't be owned does, in a sentence or two. */
export function tileExplanation(tile: Tile, view: GameState): string {
  const { fine, jail, jailCard } = wordsOf(view);
  const fees = view.settings.holidayPot ? `into ${potName(view)}` : "to the bank";
  switch (tile.type) {
    case "start":
      return (
        `Collect ${formatMoney(PASS_START_BONUS, view)} every time you pass ${startName(view)}, ` +
        `or ${formatMoney(LAND_ON_START_BONUS, view)} when you land exactly on it.`
      );
    case "jail":
      return (
        `Landing here by dice is just visiting. Players sent to ${jail.place} wait here: ` +
        `pay the ${formatMoney(JAIL_FINE, view)} ${fine}, use ${jailCard.full.a}, or try to roll doubles. ` +
        `After ${MAX_JAIL_ROLLS} failed rolls you must pay the ${fine}. Paying or using a card ends your turn.`
      );
    case "holiday":
      return view.settings.holidayPot
        ? `Land here to collect ${potName(view)}: every tax, ${fine} and card fee paid so far. It holds ${formatMoney(view.holidayPot, view)} now. ` +
            "Your turn ends there and you miss your next turn (on doubles, you only lose the extra roll)."
        : "Time off: landing here ends your turn and you miss your next turn. On doubles, you only lose the extra roll.";
    case "goToJail":
      return `Go straight to ${jail.place}. You don't pass ${startName(view)}, so you don't collect ${formatMoney(PASS_START_BONUS, view)}.`;
    case "tax":
      return tile.percent !== undefined
        ? `Pay ${formatMoney(tile.amount, view)}, or ${tile.percent}% of the money you received since your last turn, ${fees}: you choose.`
        : `Pay ${formatMoney(tile.amount, view)} ${fees}.`;
    case "chance":
    case "chest":
      return `Draw a ${deckName(view, tile.type)} card and do what it says.`;
    case "property":
    case "station":
    case "utility":
      return "";
  }
}

const COUNT_WORDS = ["1", "2", "3", "4"];

/** What landing on the tile costs, row by row. */
export function rentRows(tile: OwnableTile, settings: GameSettings): InfoRow[] {
  switch (tile.type) {
    case "property": {
      const [base, ...withBuildings] = tile.rent;
      const { house, hotel } = wordsOf({ settings });
      return [
        { label: "Rent", value: formatMoney(base, { settings }) },
        ...(settings.doubleRentOnFullSet ? [{ label: "With the whole colour set", value: formatMoney(base * 2, { settings }) }] : []),
        ...withBuildings.map((amount, i) => ({ label: `With ${i + 1 === HOTEL ? hotel.a : counted(i + 1, house)}`, value: formatMoney(amount, { settings }) })),
      ];
    }
    case "station":
      return STATION_RENT.map((amount, i) => ({
        label: i === 0 ? "1 station owned" : `${COUNT_WORDS[i] ?? i + 1} stations owned`,
        value: formatMoney(amount, { settings }),
      }));
    case "utility":
      return UTILITY_MULTIPLIER.map((multiplier, i) => ({
        label: i === 0 ? "1 utility owned" : "Both utilities owned",
        value: `${multiplier} × dice total`,
      }));
  }
}

/**
 * Which row of `rentRows(tile, settings)` landing on the tile costs now, from
 * the engine's `rentQuote`; null when nobody owns it or no rent is charged.
 */
export function currentRentRow(view: GameState, tile: OwnableTile): number | null {
  const quote = rentQuote(view, tile);
  if (!quote) return null;
  switch (quote.type) {
    case "waived":
      return null;
    case "property": {
      const fullSetRow = view.settings.doubleRentOnFullSet ? 1 : 0;
      if (quote.buildings > 0) return fullSetRow + quote.buildings;
      return quote.doubled ? 1 : 0;
    }
    case "station":
    case "utility":
      return quote.owned - 1;
  }
}
