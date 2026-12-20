/** The panel beside the board in a theme with pictures: a row for each player, a box for each set, and the trades in a drawer. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PLAYER_COLORS, applyAction, createGame, emptySide, tileNamed, type GameState, type ThemeId } from "@game/shared";
import { LookOf } from "../themes/ThemeRoot.js";
import { OffersPanel } from "./OffersPanel.js";
import { PlayerPanel } from "./PlayerPanel.js";
import { PropertiesPanel } from "./PropertiesPanel.js";

const draw = (what: ReactElement, theme: ThemeId = "city") => renderToStaticMarkup(<LookOf theme={theme}>{what}</LookOf>);
const words = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

const game = createGame({
  players: ["Ann", "Bob"].map((name, i) => ({ id: name.toLowerCase(), name, color: PLAYER_COLORS[i]!.value })),
  seed: "panel",
});

/** Ann owns these, with so many buildings on each (or a mortgage). */
function owning(tiles: Record<string, number | "mortgaged">): GameState {
  const state = structuredClone(game);
  for (const [name, what] of Object.entries(tiles)) {
    state.properties[tileNamed(name)] = { owner: "ann", buildings: what === "mortgaged" ? 0 : what, mortgaged: what === "mortgaged" };
  }
  return state;
}

describe("the players", () => {
  it("say whose turn it is, in the player's own words on their own screen", () => {
    expect(words(draw(<PlayerPanel view={game} me="ann" />))).toContain("Ann (You) Your turn $1,500");
    const others = words(draw(<PlayerPanel view={game} me="bob" />));
    expect(others).toContain("Ann Turn $1,500");
    expect(others).toContain("Bob (You) $1,500");
  });

  it("have a Trade button on the others only", () => {
    const html = draw(<PlayerPanel view={game} me="ann" trade={{ enabled: true, onOpen: () => {} }} />);
    expect(html.match(/aria-label="Trade with [^"]*"/g)).toEqual(['aria-label="Trade with Bob"']);
  });
});

describe("the properties", () => {
  const panel = (view: GameState, change: { isMe?: boolean; mine?: boolean; busy?: boolean; newSets?: Set<string> } = {}) =>
    draw(<PropertiesPanel view={view} player={view.players[0]!} busy={false} newSets={new Set()} onTileClick={() => {}} {...change} />);

  it("are counted, and listed in board order with one box for each set, then stations and utilities", () => {
    const html = panel(owning({ "Power Company": 0, "North Station": 0, "South Station": 0, "Petal Park": 0, "Lagoon Street": 0, Seabreeze: 0 }), { isMe: true });
    expect(words(html)).toContain("Your properties (6)");
    expect(html.match(/class="holdings__set"/g)).toHaveLength(4);
    const names = [...html.matchAll(/class="holding__name">([^<]*)/g)].map((m) => m[1]);
    expect(names).toEqual(["Seabreeze", "Lagoon Street", "Petal Park", "North Station", "South Station", "Power Company"]);
    // Every box has a colour, also the ones that are no set.
    expect(new Set(html.match(/--group-color:[^"]+/g)).size).toBe(4);
  });

  it("show a mortgage, houses or a hotel, and where the player can build", () => {
    const html = panel(owning({ Mudbrook: 5, "Clayton Row": 5, "Amber Hill": 2, "Citrus Court": 2, "Sunset Boulevard": 2, "West Station": "mortgaged" }));
    expect(html.match(/data-icon="hotel"/g)).toHaveLength(2);
    expect(html.match(/holding__building" data-icon="house"/g)).toHaveLength(6);
    expect(html.match(/holding__build"/g)).toHaveLength(3);
    expect(html.match(/holdings__set--full/g)).toHaveLength(2);
    expect(html.match(/holding__mortgaged/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Amber Hill: 2 houses, you can build here"');
  });

  it("offer no building on someone else's screen, or while a move plays", () => {
    const view = owning({ Mudbrook: 0, "Clayton Row": 0 });
    expect(panel(view)).toContain("holding__build");
    expect(panel(view, { mine: false })).not.toContain("holding__build");
    expect(panel(view, { busy: true })).not.toContain("holding__build");
  });

  it("shine once when a set is completed", () => {
    expect(panel(owning({ Mudbrook: 0, "Clayton Row": 0 }), { newSets: new Set(["brown:ann"]) })).toContain("holdings__set--new");
  });

  it("say so when there are none", () => {
    expect(words(panel(game))).toContain("Ann’s properties (0) No properties yet.");
  });
});

describe("the trades", () => {
  const drawer = (view: GameState, news: string[], theme?: ThemeId) =>
    draw(<OffersPanel view={view} news={news} onDismissNews={() => {}} waitReason={null} onOpen={() => {}} onWithdraw={() => {}} />, theme);

  it("are always there, closed, with a dot only when there is something new", () => {
    const quiet = drawer(game, []);
    expect(words(quiet)).toContain("Trade news");
    expect(quiet).toContain('aria-expanded="false"');
    expect(quiet).not.toContain("offers__new");
    const news = drawer(game, ["Bob declined Ann's offer"]);
    expect(news).toContain("offers__new");
    // Told to a screen reader though the drawer is closed.
    expect(news).toMatch(/role="status">Bob declined/);
  });

  it("count the offers that wait for an answer", () => {
    const sent = applyAction(game, "ann", { type: "offerTrade", to: "bob", give: { ...emptySide(), cash: 10 }, get: emptySide() });
    if (!sent.ok) throw new Error(sent.reason);
    const html = drawer(sent.state, []);
    expect(words(html)).toContain("Waiting offers (1)");
    expect(html).toContain("offers__new");
  });

  it("are not there in General while there are none", () => {
    expect(drawer(game, [], "general")).toBe("");
  });
});
