/** A piece whose walking pictures haven't come yet (loading/sheets.ts) stands as its still figure, as big as it will be. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PLAYER_COLORS, createGame } from "@game/shared";
import { StageFigure } from "../screens/StageFigure.js";
import { LOOKS, LookOf } from "../themes/ThemeRoot.js";
import { tokenNameFor, type TokenName } from "./PlayerToken.js";
import { Pieces } from "./Pieces.js";

const sheets = vi.hoisted(() => ({ here: false }));
vi.mock("../loading/sheets.js", async (real) => ({ ...(await real<object>()), useSheetsHere: () => () => sheets.here }));

const color = (piece: TokenName) => PLAYER_COLORS.find((c) => tokenNameFor(c.value) === piece)!.value;

function board(here: boolean): string {
  sheets.here = here;
  const players = createGame({ players: (["dog", "vaultor", "vesper"] as const).map((piece) => ({ id: piece, name: piece, color: color(piece) })) }).players;
  return renderToStaticMarkup(
    <LookOf theme="city">
      <Pieces players={players} />
    </LookOf>,
  );
}
const places = (html: string) => [...html.matchAll(/left:[\d.]+%;top:[\d.]+%;width:[\d.]+%/g)].map(String);

describe("before its sheets are here", () => {
  it("each piece on the board is its still figure, in the very place it will have", () => {
    const still = board(false);
    expect(still).not.toContain("piece--walker");
    for (const piece of ["dog", "vaultor", "vesper"] as const) expect(still).toContain(LOOKS.city.figure(piece));
    const walking = board(true);
    expect(walking.match(/piece--walker/g)).toHaveLength(3);
    expect(places(still)).toHaveLength(3);
    expect(places(still)).toEqual(places(walking));
  });

  it("so is a piece in the waiting room, a giant still heavy", () => {
    sheets.here = false;
    const html = renderToStaticMarkup(<StageFigure piece="vaultor" look={LOOKS.city} />);
    expect(html).toContain(LOOKS.city.figure("vaultor"));
    expect(html).toContain("stage-figure--heavy");
  });
});
