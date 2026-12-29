/** A picture that isn't here: something else is drawn in its place, and it is asked for again (13.7). */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PLAYER_COLORS, createGame } from "@game/shared";
import { Pieces, TurnFigure } from "../board/Pieces.js";
import { PlayerPortrait, PlayerToken, tokenNameFor } from "../board/PlayerToken.js";
import { LOOKS } from "../themes/ThemeRoot.js";
import { TRIES, isHeld, openImage, tryHard } from "./heldPictures.js";

// Its walk hasn't come either (sheets.ts).
vi.mock("./sheets.js", async (real) => ({ ...(await real<object>()), useSheetsHere: () => () => false }));

/** The browser's Image: its file comes, or doesn't, when told. */
class FakeImage {
  static made: FakeImage[] = [];
  onload: () => void = () => {};
  onerror: () => void = () => {};
  src = "";
  constructor() {
    FakeImage.made.push(this);
  }
}

beforeEach(() => {
  FakeImage.made = [];
  vi.stubGlobal("Image", FakeImage);
});
afterEach(() => void vi.unstubAllGlobals());

const color = PLAYER_COLORS[0]!.value;
const token = tokenNameFor(color);
const coin = LOOKS.city.coin(token);

describe("a piece whose own pictures aren't here", () => {
  // A phone that opened the home page once and then lost the internet: every coin is here, no piece's own pictures.
  it("is its coin in the players' rows, by its name, on the board and beside whose turn it is", () => {
    const player = { ...createGame({ players: [{ id: "a", name: "Ann", color }, { id: "b", name: "Bo", color: PLAYER_COLORS[1]!.value }] }).players[0]! };
    const drawn = {
      row: renderToStaticMarkup(<PlayerPortrait look={LOOKS.city} color={color} />),
      name: renderToStaticMarkup(<PlayerToken color={color} up />),
      board: renderToStaticMarkup(<Pieces players={[player]} />),
      turn: renderToStaticMarkup(<TurnFigure color={color} />),
    };
    for (const [where, html] of Object.entries(drawn)) expect(html, where).toContain(coin.whole);
    expect(drawn.row).not.toContain(coin.jumping);
    expect(drawn.name).not.toContain(coin.jumping);
    expect(drawn.name).not.toContain("coin--up");
    expect(drawn.board).toContain("piece__coin");
    expect(drawn.board).toContain('aria-label="Ann, the dog"');
    expect(drawn.board).not.toContain("piece__frames");
    expect(drawn.turn).not.toContain("piece__frames");
  });

  it("is itself again once they have come", async () => {
    for (const url of [coin.jumping, coin.empty, LOOKS.city.figure(token)]) {
      const opened = openImage(url);
      FakeImage.made.at(-1)!.onload();
      await opened;
    }
    expect(renderToStaticMarkup(<PlayerPortrait look={LOOKS.city} color={color} />)).toContain(coin.jumping);
    expect(renderToStaticMarkup(<PlayerToken color={color} up />)).toContain("coin--up");
    expect(renderToStaticMarkup(<TurnFigure color={color} />)).toContain("piece__frames");
  });
});

describe("fetching one", () => {
  it("asks once for a picture two parts of the page want, and holds it", async () => {
    const both = Promise.all([openImage("/once"), openImage("/once")]);
    expect(FakeImage.made).toHaveLength(1);
    expect(isHeld("/once")).toBe(false);
    FakeImage.made[0]!.onload();
    await both;
    expect(isHeld("/once")).toBe(true);
    await openImage("/once");
    expect(FakeImage.made).toHaveLength(1);
  });

  it("gives up after a few tries, and can be asked for again later", async () => {
    vi.useFakeTimers();
    const failing = tryHard(() => openImage("/lost"));
    for (let i = 0; i < TRIES; i++) {
      FakeImage.made.at(-1)!.onerror();
      await vi.advanceTimersByTimeAsync(5000);
    }
    expect(await failing).toBe(false);
    expect(FakeImage.made).toHaveLength(TRIES);
    const again = openImage("/lost");
    FakeImage.made.at(-1)!.onload();
    await again;
    expect(isHeld("/lost")).toBe(true);
    vi.useRealTimers();
  });
});
