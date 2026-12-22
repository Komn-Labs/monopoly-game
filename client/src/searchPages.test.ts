/**
 * The pages search engines read: the game's page (client/index.html) and the
 * rules page (client/how-to-play/index.html). Their titles and descriptions fit
 * in a search result, their structured data is valid, and the rules page tells
 * the engine's own numbers, so a rule change can't leave it saying something else.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AUCTION_MIN_RAISE,
  AUCTION_MS,
  BOARD,
  DEFAULT_SETTINGS,
  JAIL_FINE,
  LAND_ON_START_BONUS,
  MAX_DOUBLES,
  MAX_JAIL_ROLLS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PASS_START_BONUS,
  STARTING_CASH_CHOICES,
  STATION_RENT,
  TURN_LIMIT_PER_PLAYER,
  UTILITY_MULTIPLIER,
  mortgageValue,
  unmortgageCost,
  type OwnableTile,
} from "@game/shared";

const client = join(import.meta.dirname, "..");
const GAME = readFileSync(join(client, "index.html"), "utf8");
const RULES = readFileSync(join(client, "how-to-play", "index.html"), "utf8");

const head = (html: string, pattern: RegExp): string => pattern.exec(html)?.[1] ?? "";
const title = (html: string) => head(html, /<title>([^<]*)<\/title>/);
const description = (html: string) => head(html, /<meta\s+name="description"\s+content="([^"]*)"/);
const structuredData = (html: string): unknown[] =>
  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]!) as unknown);
/** The page as a reader sees it: no tags, no head, single spaces. */
const visibleText = (html: string) =>
  html
    .replace(/<head>[\s\S]*<\/head>/, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
const money = (amount: number) => `$${amount.toLocaleString("en-US")}`;
/** "A, B or C". */
const orList = (items: readonly string[]) => `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`;

describe.each([
  ["the game's page", GAME, "%SITE_URL%/"],
  ["the rules page", RULES, "%SITE_URL%/how-to-play/"],
])("%s", (_name, html, address) => {
  it("names Tyvora in a title and a description that fit in a search result", () => {
    expect(title(html)).toContain("Tyvora");
    expect(title(html).length).toBeLessThanOrEqual(65);
    expect(description(html)).toContain("Tyvora");
    expect(description(html).length).toBeGreaterThanOrEqual(70);
    expect(description(html).length).toBeLessThanOrEqual(170);
  });

  it("gives its own address, filled in when the page is built", () => {
    expect(html).toContain(`<link rel="canonical" href="${address}" />`);
    expect(html).toContain(`<meta property="og:url" content="${address}" />`);
  });

  it("has structured data that is valid JSON", () => {
    expect(structuredData(html).length).toBe(1);
  });
});

describe("the rules page", () => {
  const text = visibleText(RULES);

  it("is plain HTML: no scripts beyond its structured data", () => {
    expect(RULES).not.toMatch(/<script(?! type="application\/ld\+json")/);
  });

  it("shows every question and answer of its structured data (search engines ask for that)", () => {
    const [faq] = structuredData(RULES) as [{ mainEntity: { name: string; acceptedAnswer: { text: string } }[] }];
    expect(faq.mainEntity.length).toBeGreaterThan(0);
    for (const question of faq.mainEntity) {
      expect(text).toContain(question.name);
      // The answer may be worded for the page; its first sentence is the same.
      expect(text).toContain(question.acceptedAnswer.text.split(". ")[0]!.replace(/\.$/, ""));
    }
  });

  it("tells the engine's numbers", () => {
    const tax = (name: string) => BOARD.find((tile) => tile.name === name && tile.type === "tax") as { amount: number; percent?: number };
    const income = tax("Income Tax");
    const anyTile = BOARD.find((tile) => tile.type === "property") as OwnableTile;

    expect(text).toContain(`for ${MIN_PLAYERS} to ${MAX_PLAYERS} players`);
    expect(text).toContain(`the bank pays you ${money(PASS_START_BONUS)}`);
    expect(text).toContain(`land exactly on Start and it pays ${money(LAND_ON_START_BONUS)}`);
    expect(MAX_DOUBLES).toBe(3);
    expect(text).toContain("three doubles in one turn send you to jail");
    expect(text).toContain(`Pay ${money(income.amount)}, or ${income.percent}% of the money you received this round`);
    expect(text).toContain(`Luxury Tax Pay ${money(tax("Luxury Tax").amount)}`);
    expect(text).toContain(`beat the highest by at least ${money(AUCTION_MIN_RAISE)}`);
    expect(text).toContain(`closes ${AUCTION_MS / 1000} seconds after the last bid`);
    expect(text).toContain(`${orList(STATION_RENT.map(money))}, for 1, 2, 3 or 4 stations`);
    expect(text).toContain(`${UTILITY_MULTIPLIER[0]} times the dice roll if you own one, ${UTILITY_MULTIPLIER[1]} times if you own both`);
    expect(mortgageValue(anyTile)).toBe(Math.floor(anyTile.price / 2));
    expect(text).toContain("the bank pays you half its price");
    expect(unmortgageCost(anyTile)).toBe(Math.ceil((anyTile.price * 55) / 100));
    expect(text).toContain("pay the bank 55% of the tile's price");
    expect(text).toContain(`pay a ${money(JAIL_FINE)} fine`);
    expect(MAX_JAIL_ROLLS).toBe(3);
    expect(text).toContain("for up to three turns");
    expect(text).toContain(`ends after ${TURN_LIMIT_PER_PLAYER} turns for each player`);
    expect(text).toContain(`Starting money : ${orList(STARTING_CASH_CHOICES.map(money))}.`);
  });

  it("says which house rules are on unless the host turns them off", () => {
    const onByDefault = (label: string) => new RegExp(`${label}[^.]*\\(on unless the host turns it off\\)`).test(text);
    expect(onByDefault("Auctions")).toBe(DEFAULT_SETTINGS.auctions);
    expect(onByDefault("Double rent on a full set")).toBe(DEFAULT_SETTINGS.doubleRentOnFullSet);
    expect(onByDefault("Collect rent in jail")).toBe(DEFAULT_SETTINGS.collectRentInJail);
    expect(onByDefault("Holiday pot")).toBe(DEFAULT_SETTINGS.holidayPot);
  });
});
