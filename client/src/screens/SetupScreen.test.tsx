/** The setup page for a game on one screen: in the board's middle on a computer, a screen of its own on a phone (13.3). */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PLAYER_COLORS } from "@game/shared";
import { LookOf } from "../themes/ThemeRoot.js";
import { SetupScreen } from "./SetupScreen.js";
import type { LocalGameSetup } from "../game/useLocalGame.js";

/** A window as wide and high as given, as `matchMedia` sees it (as in PhoneParts.test.tsx). */
function windowOf(width: number, height: number) {
  const matches = (query: string) =>
    query.split(",").some((part) => {
      const ratio = /max-aspect-ratio:\s*(\d+)\/(\d+)/.exec(part);
      const high = /max-height:\s*(\d+)px/.exec(part);
      if (ratio) return width / height <= Number(ratio[1]) / Number(ratio[2]);
      return high ? height <= Number(high[1]) : false;
    });
  vi.stubGlobal("window", { matchMedia: (query: string) => ({ matches: matches(query), addEventListener() {}, removeEventListener() {} }) });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const players = ["Ann", "Bob", "Cat"].map((name, i) => ({ id: `p${i + 1}`, name, color: PLAYER_COLORS[i]!.value }));
const setup: LocalGameSetup = { status: "setup", lastPlayers: players, startGame: () => {} };
const show = () =>
  renderToStaticMarkup(
    <LookOf theme="city">
      <SetupScreen setup={setup} theme="city" onPickTheme={() => {}} />
    </LookOf>,
  );
const count = (html: string, pattern: RegExp) => html.match(new RegExp(pattern, "g"))?.length ?? 0;

describe("the setup page on a computer", () => {
  it("stands in the board's middle, with every row's pieces to choose from", () => {
    windowOf(1280, 900);
    const html = show();
    expect(html).toContain('class="board"');
    expect(html).not.toContain("setup-phone");
    expect(count(html, /class="setup__colors"/)).toBe(3);
    expect(html).not.toContain("setup__piece");
    expect(html).not.toContain("setup__lineup");
  });
});

describe("the setup page on a phone", () => {
  for (const [width, height, held] of [
    [390, 844, "upright"],
    [844, 390, "on its side"],
  ] as const) {
    it(`is a screen of its own, without the board (${held})`, () => {
      windowOf(width, height);
      const html = show();
      expect(html).toContain('class="app setup-phone"');
      expect(html).not.toContain('class="board"');
      expect(html).toContain("Start game");
      expect(html).toContain('name="theme"');
    });
  }

  it("shows each player's piece as a button that opens the others; none open at first", () => {
    windowOf(390, 844);
    const html = show();
    expect(count(html, /class="setup__piece"/)).toBe(3);
    expect(html).toContain('aria-label="Player 1 piece: Dog"');
    expect(html).toContain('aria-label="Player 2 piece: Cat"');
    expect(count(html, /aria-expanded="false"/)).toBe(3);
    expect(html).not.toContain("setup__colors");
  });

  it("stands the players' figures in the room left over, one each", () => {
    windowOf(390, 844);
    const html = show();
    expect(html).toMatch(/<div class="setup__lineup" aria-hidden="true">/);
    expect(count(html, /class="setup__figure"/)).toBe(3);
  });

  it("keeps the names to type and the buttons to add and remove players", () => {
    windowOf(390, 844);
    const html = show();
    expect(html).toContain('aria-label="Player 3 name"');
    expect(html).toContain('value="Cat"');
    expect(html).toContain('aria-label="Remove player 3"');
    expect(html).toContain("+ Add player");
  });
});
