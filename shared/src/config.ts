/** Room settings. The room host will be able to change these in the lobby. */
export interface GameSettings {
  maxPlayers: number;
  startingCash: number;
  /** Put unbought properties up for auction when a player declines to buy. */
  auctions: boolean;
  /** Double the base rent when a player owns a full colour set. */
  doubleRentOnFullSet: boolean;
  /** Taxes and fees collect in a pot; landing on the Holiday tile pays it out. */
  holidayPot: boolean;
  /** Players in jail still collect rent. */
  collectRentInJail: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  maxPlayers: 6,
  startingCash: 1500,
  auctions: true,
  doubleRentOnFullSet: true,
  holidayPot: false,
  collectRentInJail: true,
};

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const MAX_NAME_LENGTH = 20;
export const JAIL_FINE = 50;

/** The lowest first bid in an auction. */
export const AUCTION_MIN_BID = 10;
/** Each bid must beat the highest bid by at least this much. */
export const AUCTION_MIN_RAISE = 10;
