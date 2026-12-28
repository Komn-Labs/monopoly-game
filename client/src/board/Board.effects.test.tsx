/** The board draws a tile's effect, and drops in the building just built. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WORDS, createGame } from "@game/shared";
import { Board } from "./Board.js";

const game = createGame({
  players: [
    { id: "a", name: "Ann", color: "#f00" },
    { id: "b", name: "Bob", color: "#00f" },
  ],
  seed: "effects",
});
const properties = { ...game.properties, 1: { owner: "a", buildings: 2, mortgaged: false } };
const count = (html: string, part: string) => html.split(part).length - 1;

describe("effects on the board", () => {
  it("shows none when nothing happened", () => {
    const html = renderToStaticMarkup(<Board words={WORDS.city} players={game.players} properties={properties} />);
    expect(html).not.toContain("tile__effect");
    expect(html).not.toContain("building--new");
  });

  it("drops in only the house just built", () => {
    const html = renderToStaticMarkup(
      <Board words={WORDS.city} players={game.players} properties={properties} effects={[{ id: 1, kind: "tile", tileIndex: 1, how: "built" }]} />,
    );
    expect(count(html, "tile__effect--built")).toBe(1);
    expect(count(html, "building--new")).toBe(1);
  });

  it("shows the latest effect on a tile, and no building drops for a purchase", () => {
    const html = renderToStaticMarkup(
      <Board
        words={WORDS.city}
        players={game.players}
        properties={properties}
        effects={[
          { id: 1, kind: "tile", tileIndex: 1, how: "built" },
          { id: 2, kind: "tile", tileIndex: 1, how: "bought" },
        ]}
      />,
    );
    expect(count(html, "tile__effect ")).toBe(1);
    expect(html).toContain("tile__effect--bought");
    expect(html).not.toContain("building--new");
  });
});
