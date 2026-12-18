/**
 * Tips shown while a page loads: short, true rules of this game. The numbers
 * come from the engine (`@game/shared`), so a tip can't go out of date when a
 * rule changes. Tips are extra: nothing a player needs is only here.
 */
import { AUCTION_MS, DEFAULT_SETTINGS, JAIL_FINE, LAND_ON_START_BONUS, MAX_DOUBLES, PASS_START_BONUS } from "@game/shared";

const money = (amount: number) => `$${amount.toLocaleString("en-US")}`;

export const LOADING_TIPS: readonly string[] = [
  `Pass Start for ${money(PASS_START_BONUS)}, or land right on it for ${money(LAND_ON_START_BONUS)}.`,
  `Doubles roll again, but ${MAX_DOUBLES} doubles in a row send you straight to Jail.`,
  `Stuck in Jail? Pay ${money(JAIL_FINE)} to walk out, or try to roll doubles.`,
  `With auctions on, a property nobody buys goes to auction: the last bid wins ${AUCTION_MS / 1000} seconds after it is made.`,
  "Short of cash? Mortgage a property for half its price, and pay 55% to get it back.",
  "Houses go up evenly: build one on every property of a set before a second on any.",
  "With the usual rules, owning a whole colour set doubles its rent, even before you build.",
  `Players start with ${money(DEFAULT_SETTINGS.startingCash)} unless the host picks another amount.`,
  "One trade can swap properties, cash and jail cards all at once.",
];

/** How long each tip stays up. */
export const TIP_MS = 7000;

/** The tip to show `elapsedMs` into a wait, starting from `first`. */
export const tipAt = (first: number, elapsedMs: number) =>
  LOADING_TIPS[(first + Math.floor(Math.max(0, elapsedMs) / TIP_MS)) % LOADING_TIPS.length]!;
