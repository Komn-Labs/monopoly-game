/**
 * How a bot likes to play (docs/BOTS.md, section 4). Each bot gets one of four
 * styles at random and a skill from 0.6 to 1.0, which sets how often it makes
 * a small, human mistake (a legal choice that isn't quite the best).
 *
 * The numbers are starting points, tuned with `npm run check:bots` so that no
 * style wins far more often than the others.
 */

export type BotStyle = "careful" | "steady" | "bold" | "trader";

export const BOT_STYLES: readonly BotStyle[] = ["careful", "steady", "bold", "trader"];

/** What a style does, in numbers. */
export interface StyleNumbers {
  /** Buys a tile when its cash after the purchase stays at least this. */
  buyReserve: number;
  /** Bids in an auction up to this times the tile's price… */
  bidFactor: number;
  /** …plus this share of what the tile adds to a set, completing or blocking one (value.ts). */
  setPremium: number;
  /** Builds while its cash after the house stays at least this. */
  buildReserve: number;
  /**
   * Houses it stops at on each tile (3 earns the most for the money) until its
   * cash after building would be at least `richAt`; 5 is a hotel.
   */
  houseCap: number;
  richAt: number;
  /**
   * In jail: pays (or uses a card) to get out at once, or stays and rolls for
   * doubles once the board is dangerous (most tiles bought and built on).
   */
  jail: "pay" | "stayLate";
  /** Pays off a mortgage while its cash after stays at least this. */
  unmortgageReserve: number;
}

export const STYLES: Readonly<Record<BotStyle, StyleNumbers>> = {
  careful: { buyReserve: 350, bidFactor: 0.9, setPremium: 0.5, buildReserve: 300, houseCap: 3, richAt: 900, jail: "stayLate", unmortgageReserve: 450 },
  steady: { buyReserve: 200, bidFactor: 1.0, setPremium: 0.5, buildReserve: 200, houseCap: 5, richAt: 0, jail: "pay", unmortgageReserve: 350 },
  bold: { buyReserve: 50, bidFactor: 1.3, setPremium: 0.5, buildReserve: 50, houseCap: 5, richAt: 0, jail: "pay", unmortgageReserve: 200 },
  trader: { buyReserve: 150, bidFactor: 1.1, setPremium: 1, buildReserve: 150, houseCap: 5, richAt: 0, jail: "pay", unmortgageReserve: 300 },
};

/** A bot's way of playing: its style and its skill (0.6 to 1.0). */
export interface BotPersonality {
  style: BotStyle;
  skill: number;
}

export const MIN_SKILL = 0.6;
export const MAX_SKILL = 1.0;

/**
 * How often a bot makes a small mistake: 2 % of choices at skill 1.0, up to
 * 8 % at skill 0.6.
 */
export function mistakeChance(skill: number): number {
  const s = Math.min(MAX_SKILL, Math.max(MIN_SKILL, skill));
  return 0.02 + (0.06 * (MAX_SKILL - s)) / (MAX_SKILL - MIN_SKILL);
}

/** A personality picked at random: any style, a skill from 0.6 to 1.0. */
export function randomPersonality(random: () => number): BotPersonality {
  const style = BOT_STYLES[Math.floor(random() * BOT_STYLES.length)]!;
  return { style, skill: MIN_SKILL + random() * (MAX_SKILL - MIN_SKILL) };
}
