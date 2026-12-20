/** Model city's one card for a tile that was clicked and for an auction: who it is about, and the buttons on it. General keeps its windows. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PLAYER_COLORS, createGame, tileNamed, type GameState, type ThemeId } from "@game/shared";
import type { Viewer } from "../game/viewer.js";
import { LookOf } from "../themes/ThemeRoot.js";
import { AuctionDialog } from "./AuctionDialog.js";
import { TileDetails } from "./TileDetails.js";

const draw = (what: ReactElement, theme: ThemeId = "city") => renderToStaticMarkup(<LookOf theme={theme}>{what}</LookOf>);
const words = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
/** Each button as a player hears it, and "(off)" when it doesn't work now. */
const buttons = (html: string) =>
  [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/gs)].map(([, attributes, inside]) => {
    const off = /\sdisabled|aria-disabled="true"/.test(attributes!);
    return (/aria-label="([^"]*)"/.exec(attributes!)?.[1] ?? words(inside!)) + (off ? " (off)" : "");
  });

function game(): GameState {
  const state = createGame({
    players: ["Ann", "Bob", "Cas"].map((name, i) => ({ id: name.toLowerCase(), name, color: PLAYER_COLORS[i]!.value })),
    seed: "cards",
  });
  return structuredClone(state);
}

describe("a tile that was clicked", () => {
  // The window remembers what had the focus, to give it back; these tests have no page.
  vi.stubGlobal("document", { activeElement: null });
  const view = game();
  const own = (owner: string, name: string, buildings = 0, mortgaged = false) => {
    view.properties[tileNamed(name)] = { owner, buildings, mortgaged };
  };
  own("ann", "Mudbrook", 1);
  own("ann", "Clayton Row", 1);
  own("ann", "North Station");
  own("ann", "Ruby Lane", 0, true);
  own("bob", "Honey Way");
  const open = (name: string, change: { busy?: boolean; mine?: boolean; view?: GameState; theme?: ThemeId } = {}) =>
    draw(
      <TileDetails
        tileIndex={tileNamed(name)}
        view={change.view ?? view}
        onClose={() => {}}
        actingPlayerId={change.mine === false ? undefined : "ann"}
        busy={change.busy}
        onAct={() => {}}
      />,
      change.theme,
    );

  it("shows its owner, and what they can do with it, with the price", () => {
    const html = open("Mudbrook");
    expect(words(html)).toMatch(/^Ann /);
    expect(buttons(html)).toEqual(["Close", "Build house $50", "Sell house +$25", expect.stringMatching(/^Mortgage \+\$30: .*\(off\)$/)]);
    // Pointing at an icon says the same, or why it doesn't work.
    expect(html).toContain('data-tip="Build house $50"');
    expect(html).not.toContain('data-tip="Mortgage');
  });

  it("marks the rent charged now", () => {
    expect(open("Mudbrook")).toMatch(/aria-current="true"><dt>1 house<\/dt>/);
  });

  it("has one button in words for a station", () => {
    const html = open("North Station");
    expect(buttons(html)).toEqual(["Close", "Mortgage +$100"]);
    expect(words(html)).toContain("Mortgage +$100");
  });

  it("offers to pay a mortgage back", () => {
    const html = open("Ruby Lane");
    expect(words(html)).toContain("No rent for now");
    expect(buttons(html).at(-1)).toBe("Unmortgage $132");
  });

  it("has no buttons but Close on someone else's place, one for sale, or someone else's turn", () => {
    expect(words(open("Honey Way"))).toMatch(/^Bob /);
    expect(words(open("Coral Bay"))).toMatch(/^For sale /);
    for (const html of [open("Honey Way"), open("Coral Bay"), open("Mudbrook", { mine: false }), open("Holiday")]) {
      expect(buttons(html)).toEqual(["Close"]);
    }
  });

  it("waits while a move plays", () => {
    expect(buttons(open("Mudbrook", { busy: true })).slice(1).every((b) => b.endsWith("(off)"))).toBe(true);
  });

  it("says when no rent is paid because its owner is in jail", () => {
    const jailed = structuredClone(view);
    jailed.settings.collectRentInJail = false;
    jailed.players[1]!.inJail = true;
    expect(words(open("Honey Way", { view: jailed }))).toContain("None while Bob is in jail");
  });

  it("keeps its window in General", () => {
    const html = open("Mudbrook", { theme: "general" });
    expect(html).toContain("tile-controls");
    expect(html).not.toContain("place-card");
  });
});

describe("an auction", () => {
  const at = (highBid: number, highBidderId: string | null): GameState => {
    const state = game();
    const tileIndex = tileNamed("Petal Park");
    state.turn.stage = { type: "auction", tileIndex, highBid, highBidderId };
    return state;
  };
  const open = (state: GameState, me: Viewer, theme?: ThemeId) =>
    draw(<AuctionDialog state={state} me={me} busy={false} countdownMs={10_000} onBid={() => {}} />, theme);

  it("starts with no bids, the least that can be bid, and the time left", () => {
    const html = open(at(0, null), "bob");
    expect(words(html)).toContain("No bids yet 10 Petal Park First bid from $2");
    expect(words(html)).toContain("Your bid");
    expect(buttons(html)).toEqual(["Bob bids $2", "Bob bids $10", "Bob bids $100"]);
  });

  it("shows who is in front, the highest bid, and the next bids", () => {
    const html = open(at(120, "ann"), "bob");
    expect(words(html)).toContain("Ann 10 Petal Park Highest bid $120 Price $160");
    expect(buttons(html)).toEqual(["Bob bids $122", "Bob bids $130", "Bob bids $220"]);
  });

  it("tells the one in front why they can't bid", () => {
    const html = open(at(120, "ann"), "ann");
    expect(buttons(html).every((b) => b.endsWith("(off)"))).toBe(true);
    expect(words(html)).toMatch(/You already have the highest bid/);
  });

  it("passes the bid on only when everyone plays on one screen", () => {
    expect(words(open(at(0, null), null))).toContain("Bob’s bid");
    expect(buttons(open(at(0, null), null))).toContain("Pass ›");
    expect(buttons(open(at(0, null), "bob"))).not.toContain("Pass ›");
  });

  it("keeps its window in General, with the same bids", () => {
    const html = open(at(120, "ann"), "bob", "general");
    expect(html).toContain("auction__body");
    expect(html).not.toContain("place-card");
    expect(buttons(html)).toEqual(["Bob bids $122", "Bob bids $130", "Bob bids $220"]);
  });
});
