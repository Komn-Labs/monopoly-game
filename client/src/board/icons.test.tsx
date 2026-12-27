/**
 * The token follows the player's colour, so two players in one game never
 * share a token, and every tile has an icon of the theme's.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BOARD, PLAYER_COLORS, plainTileName } from "@game/shared";
import { TOKENS, PlayerToken, tokenNameFor } from "./PlayerToken.js";
import { TileGlyph } from "./TileIcons.js";

describe("tokenNameFor", () => {
  it("gives every player colour its own token", () => {
    const names = PLAYER_COLORS.map((c) => tokenNameFor(c.value));
    expect(new Set(names).size).toBe(PLAYER_COLORS.length);
  });

  it("always answers with a known token, even for a colour we don't list", () => {
    expect(TOKENS.map((t) => t.name)).toContain(tokenNameFor("#123456"));
    expect(tokenNameFor("#123456")).toBe(tokenNameFor("#123456"));
  });
});

describe("PlayerToken", () => {
  it("is named for screen readers when it has a name, and hidden when the name is beside it", () => {
    const named = renderToStaticMarkup(<PlayerToken color={PLAYER_COLORS[0]!.value} name="Ann" />);
    expect(named).toContain('aria-label="Ann, the dog"');
    expect(renderToStaticMarkup(<PlayerToken color={PLAYER_COLORS[0]!.value} />)).toContain('aria-hidden="true"');
  });

  it("is drawn in the player's colour", () => {
    expect(renderToStaticMarkup(<PlayerToken color="#abcdef" />)).toContain("--player-color:#abcdef");
  });
});

describe("TileGlyph", () => {
  it("draws the theme's icon for every tile, the places too", () => {
    for (const tile of BOARD) expect(renderToStaticMarkup(<TileGlyph tile={tile} />), plainTileName(tile.index)).toContain("<svg");
  });

  it("tells the two taxes apart", () => {
    const tax = BOARD.filter((t) => t.type === "tax").map((t) => renderToStaticMarkup(<TileGlyph tile={t} />));
    expect(tax).toHaveLength(2);
    expect(tax[0]).not.toBe(tax[1]);
  });
});
