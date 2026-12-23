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

describe("the setup page with computer players", () => {
  const withBots: LocalGameSetup = {
    status: "setup",
    lastPlayers: [
      { id: "p1", name: "Ann", color: PLAYER_COLORS[0]!.value },
      { id: "p2", name: "Nimal", color: PLAYER_COLORS[1]!.value, bot: true },
      { id: "p3", name: "Aiko", color: PLAYER_COLORS[2]!.value, bot: true },
    ],
    startGame: () => {},
  };
  const showWith = (game: LocalGameSetup) =>
    renderToStaticMarkup(
      <LookOf theme="city">
        <SetupScreen setup={game} theme="city" onPickTheme={() => {}} />
      </LookOf>,
    );

  it("lets each seat be a person or a bot, and adds either", () => {
    windowOf(1280, 900);
    const html = showWith(setup);
    expect(count(html, /class="setup__kind /)).toBe(3);
    expect(html).toContain("+ Add bot");
    expect(html).toContain("+ Add player");
    expect(count(html, /aria-pressed="true"/)).toBe(0);
  });

  it("shows the last game's bots as bots, with the robot, and keeps the only person from becoming one or being removed", () => {
    windowOf(1280, 900);
    const html = showWith(withBots);
    expect(count(html, /aria-pressed="true"/)).toBe(2);
    expect(count(html, /aria-label="Computer player"/)).toBe(2);
    // Player 1 is the only person: their kind button and their remove button are disabled.
    expect(html).toMatch(/aria-label="Player 1 is a person[^"]*"[^>]*disabled=""/);
    expect(html).toMatch(/aria-label="Remove player 1"[^>]*disabled=""/);
    expect(html).not.toMatch(/aria-label="Remove player 2"[^>]*disabled=""/);
  });
});
