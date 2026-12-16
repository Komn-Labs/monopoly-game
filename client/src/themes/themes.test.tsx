/** Every theme has all its pictures, and choosing one changes the board, pieces, buildings and cards. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BOARD, CARDS, DEFAULT_SETTINGS, HOTEL, THEMES, createGame, isOwnable, tileNamed, type CardDeck, type OwnableTile, type ThemeId } from "@game/shared";
import { Board } from "../board/Board.js";
import { TOKENS } from "../board/PlayerToken.js";
import { rentLines } from "../dialogs/PlaceCard.js";
import { TileCard } from "../dialogs/TileCard.js";
import { rentRows } from "../dialogs/tileInfo.js";
import { ColorPicker } from "../screens/ColorPicker.js";
import { ThemePicker } from "../screens/ThemePicker.js";
import { OWN_SCENES } from "./city/look.js";
import { LOOKS, LookOf } from "./ThemeRoot.js";

const draw = (theme: ThemeId, what: ReactElement) => renderToStaticMarkup(<LookOf theme={theme}>{what}</LookOf>);
const tile = (name: string) => BOARD[tileNamed(name)] as OwnableTile;
const decks = Object.keys(CARDS) as CardDeck[];

describe.each(THEMES.filter((t) => LOOKS[t.id]).map((t) => [t.name, LOOKS[t.id]!] as const))("%s", (_name, look) => {
  it("has a coin and a figure for every piece", () => {
    const pictures = TOKENS.flatMap(({ name }) => [...Object.values(look.coin(name)), look.figure(name)]);
    expect(pictures).toHaveLength(TOKENS.length * 4);
    expect(new Set(pictures).size).toBe(pictures.length);
    expect(pictures.every(Boolean)).toBe(true);
  });

  it("has a scene of its own for every tile that can be owned, and for both taxes", () => {
    const scenes = BOARD.filter((t) => isOwnable(t) || t.type === "tax").map((t) => look.scene(t));
    expect(scenes).toHaveLength(30);
    expect(scenes.every(Boolean)).toBe(true);
    expect(new Set(scenes).size).toBe(30);
  });

  it("has a picture for every card, a house, a hotel and the middle of the board", () => {
    for (const deck of decks) for (const id of CARDS[deck].keys()) expect(look.cardScene(deck, id)).toBeTruthy();
    expect(new Set([look.house, look.hotel, look.centre]).size).toBe(3);
  });
});

describe("Model city's cards with a scene of their own", () => {
  it("are the cards the scenes were drawn for", () => {
    const words: Record<string, RegExp> = { garden: /garden/i, "go-back": /go back 3/i, "jail-free": /jail/i };
    for (const [card, scene] of Object.entries(OWN_SCENES)) {
      const [deck, id] = card.split(":") as [CardDeck, string];
      expect(CARDS[deck][Number(id)]!.text).toMatch(words[scene]!);
    }
  });
});

describe("a game in each theme", () => {
  const game = createGame({
    players: [
      { id: "a", name: "Ann", color: "#ef4444" },
      { id: "b", name: "Bob", color: "#3b82f6" },
    ],
  });
  const properties = { ...game.properties, 1: { owner: "a", buildings: 2, mortgaged: false }, 3: { owner: "a", buildings: HOTEL, mortgaged: false } };
  const board = (theme: ThemeId) => draw(theme, <Board players={game.players} currentPlayerId="a" properties={properties} />);

  it("General draws its own tokens on the tiles, and no pictures of a theme", () => {
    const html = board("general");
    expect(html).toContain("tile__tokens");
    expect(html).not.toMatch(/class="pieces"|coin|\.webp/);
  });

  it("Model city stands each player's figure over the board instead", () => {
    const html = board("city");
    expect(html).not.toContain("tile__tokens");
    expect(html.match(/class="piece /g)).toHaveLength(2);
    expect(html).toContain('alt="Ann, the dog"');
    expect(html).toContain('alt="Bob, the cat"');
    expect(html.match(/src="[^"]*small-house/g)).toHaveLength(2);
    expect(html.match(/src="[^"]*small-hotel/g)).toHaveLength(1);
  });

  it("Model city's colours are picked by their coin", () => {
    const picker = <ColorPicker label="Colour" value="#ef4444" taken={[]} onPick={() => {}} />;
    expect(draw("city", picker).match(/swatch__coin/g)).toHaveLength(8);
    expect(draw("general", picker)).not.toContain("swatch__coin");
  });
});

describe("Model city's property card", () => {
  it("shows the same rents as General's, in the same order, in every kind of tile and rule", () => {
    for (const settings of [DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, doubleRentOnFullSet: false }]) {
      for (const t of BOARD.filter(isOwnable)) {
        const lines = rentLines(t, settings);
        expect(lines.map((l) => l.value.replace("the dice", "dice total"))).toEqual(rentRows(t, settings).map((r) => r.value));
        expect(new Set(lines.map((l) => l.label)).size).toBe(lines.length);
      }
    }
  });

  it("draws the houses on each row", () => {
    const lines = rentLines(tile("Mudbrook"), DEFAULT_SETTINGS);
    expect(lines.map((l) => l.label)).toEqual(["No houses", "Whole set, no houses", "1 house", "2 houses", "3 houses", "4 houses", "Hotel"]);
    expect(lines.map((l) => l.houses)).toEqual([0, 0, 1, 2, 3, 4, 0]);
    expect(lines.map((l) => l.hotel)).toEqual([false, false, false, false, false, false, true]);
    expect(rentLines(tile("Mudbrook"), { ...DEFAULT_SETTINGS, doubleRentOnFullSet: false }).map((l) => l.houses)).toEqual([0, 1, 2, 3, 4, 0]);
  });

  it("marks the rent charged now, and turns over when mortgaged", () => {
    const now = draw("city", <TileCard tile={tile("Mudbrook")} settings={DEFAULT_SETTINGS} currentRow={3} />);
    expect(now).toMatch(/aria-current="true"><dt><span>2 houses<\/span>/);
    const mortgaged = draw("city", <TileCard tile={tile("Mudbrook")} settings={DEFAULT_SETTINGS} mortgaged />);
    expect(mortgaged).toContain("No rent for now");
    expect(mortgaged).toContain("$33");
    expect(mortgaged).not.toContain("2 houses");
  });
});

describe("ThemePicker", () => {
  const picker = (value: ThemeId, canChange: boolean) => renderToStaticMarkup(<ThemePicker value={value} canChange={canChange} onPick={() => {}} />);

  it("offers every theme, with the chosen one picked, each drawn in its own look", () => {
    const html = picker("city", true);
    for (const { id, name } of THEMES) {
      expect(html).toContain(`value="${id}"`);
      expect(html).toContain(`>${name}<`);
    }
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="city"|<input[^>]*value="city"[^>]*checked=""/);
    expect(html).toContain("small-hotel");
    expect(html).toMatch(/themes__sample--general.*<svg/);
  });

  it("is shut for everyone but the host", () => {
    expect(picker("city", true)).not.toContain("disabled");
    expect(picker("city", false)).toMatch(/<fieldset[^>]*disabled/);
    expect(picker("city", false)).toContain("The host chooses this.");
  });
});
