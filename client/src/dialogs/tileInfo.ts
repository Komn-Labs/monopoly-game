/**
 * The facts printed on a tile card (rent table, house cost) and in the tile
 * details (owner, rent now), from the board data and the game state.
 * Pure, so it can be tested. Amounts come from the engine (`rentFor`,
 * `mortgageValue`); this file only words them.
 */
import {
  BOARD,
  DECK_NAMES,
  JAIL_FINE,
  MAX_JAIL_ROLLS,
  PASS_START_BONUS,
  STATION_RENT,
  UTILITY_MULTIPLIER,
  getPlayer,
  mortgageValue,
  ownsWholeGroup,
  rentFor,
  type GameSettings,
  type GameState,
  type OwnableTile,
  type Tile,
} from "@game/shared";
import { formatMoney } from "../game/format.js";

export interface InfoRow {
  label: string;
  value: string;
  /** A player's colour, for a dot before the value. */
  color?: string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Who owns the tile and what landing on it costs right now. */
export function tileFacts(view: GameState, tile: OwnableTile): InfoRow[] {
  const property = view.properties[tile.index];
  const owner = property?.owner ? getPlayer(view, property.owner) : undefined;
  if (!property || !owner) {
    return [
      { label: "Owner", value: "Nobody: for sale" },
      { label: "Mortgage value", value: formatMoney(mortgageValue(tile)) },
    ];
  }

  const countOwned = (type: "station" | "utility") =>
    BOARD.filter((t) => t.type === type && view.properties[t.index]?.owner === owner.id).length;

  let rentNow: string;
  if (property.mortgaged) {
    rentNow = "None: it's mortgaged";
  } else if (owner.inJail && !view.settings.collectRentInJail) {
    rentNow = `None while ${owner.name} is in jail`;
  } else if (tile.type === "utility") {
    const count = countOwned("utility");
    rentNow = `${UTILITY_MULTIPLIER[count - 1] ?? 0} × dice total (${count === 1 ? "1 utility" : "both utilities"} owned)`;
  } else if (tile.type === "station") {
    rentNow = `${formatMoney(rentFor(view, tile))} (${plural(countOwned("station"), "station", "stations")} owned)`;
  } else {
    const amount = formatMoney(rentFor(view, tile));
    if (property.buildings === 5) rentNow = `${amount} (with a hotel)`;
    else if (property.buildings > 0) rentNow = `${amount} (with ${plural(property.buildings, "house", "houses")})`;
    else if (view.settings.doubleRentOnFullSet && ownsWholeGroup(view, owner.id, tile.index)) {
      rentNow = `${amount} (whole colour set: doubled)`;
    } else rentNow = amount;
  }

  return [
    { label: "Owner", value: owner.name, color: owner.color },
    { label: "Rent now", value: rentNow },
    {
      label: "Mortgage value",
      value: property.mortgaged ? `${formatMoney(mortgageValue(tile))} (mortgaged)` : formatMoney(mortgageValue(tile)),
    },
  ];
}

/** What a tile that can't be owned does, in a sentence or two. */
export function tileExplanation(tile: Tile, view: GameState): string {
  const fees = view.settings.holidayPot ? "into the Holiday pot" : "to the bank";
  switch (tile.type) {
    case "start":
      return `Collect ${formatMoney(PASS_START_BONUS)} every time you pass or land on Start.`;
    case "jail":
      return (
        "Landing here by dice is just visiting. Players sent to jail wait here: " +
        `pay the ${formatMoney(JAIL_FINE)} fine, use a get out of jail card, or try to roll doubles. ` +
        `After ${MAX_JAIL_ROLLS} failed rolls you must pay the fine and move.`
      );
    case "holiday":
      return view.settings.holidayPot
        ? `Land here to collect the Holiday pot: every tax, fine and card fee paid so far. It holds ${formatMoney(view.holidayPot)} now.`
        : "A free rest: nothing happens here.";
    case "goToJail":
      return `Go straight to jail. You don't pass Start, so you don't collect ${formatMoney(PASS_START_BONUS)}.`;
    case "tax":
      return `Pay ${formatMoney(tile.amount)} ${fees}.`;
    case "chance":
    case "chest":
      return `Draw a ${DECK_NAMES[tile.type]} card and do what it says.`;
    case "property":
    case "station":
    case "utility":
      return "";
  }
}

const HOUSE_LABELS = ["With 1 house", "With 2 houses", "With 3 houses", "With 4 houses", "With a hotel"];
const COUNT_WORDS = ["1", "2", "3", "4"];

/** What landing on the tile costs, row by row. */
export function rentRows(tile: OwnableTile, settings: GameSettings): InfoRow[] {
  switch (tile.type) {
    case "property": {
      const [base, ...withBuildings] = tile.rent;
      return [
        { label: "Rent", value: formatMoney(base) },
        ...(settings.doubleRentOnFullSet ? [{ label: "With the whole colour set", value: formatMoney(base * 2) }] : []),
        ...withBuildings.map((amount, i) => ({ label: HOUSE_LABELS[i] ?? `With ${i + 1} buildings`, value: formatMoney(amount) })),
      ];
    }
    case "station":
      return STATION_RENT.map((amount, i) => ({
        label: i === 0 ? "1 station owned" : `${COUNT_WORDS[i] ?? i + 1} stations owned`,
        value: formatMoney(amount),
      }));
    case "utility":
      return UTILITY_MULTIPLIER.map((multiplier, i) => ({
        label: i === 0 ? "1 utility owned" : "Both utilities owned",
        value: `${multiplier} × dice total`,
      }));
  }
}

/** A line under the rent table, or null. */
export function tileFootnote(tile: OwnableTile): string | null {
  return tile.type === "property" ? `Houses and hotels cost ${formatMoney(tile.houseCost)} each` : null;
}
