/** The game on a phone (8.4): the players along the top, the news under the board, sheets, tap to roll, always Model city. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PLAYER_COLORS, THEMES, availableActions, createGame, isTurnActionType, type GameState } from "@game/shared";
import { ActionBar } from "../game/ActionBar.js";
import { Dice } from "../game/Dice.js";
import type { LogEntry } from "../game/log.js";
import { PHONE_LAYOUT, phoneNow, useScreenTheme } from "../game/usePhoneLayout.js";
import { LookOf } from "../themes/ThemeRoot.js";
import { OffersPanel } from "./OffersPanel.js";
import { KickWords, NewsLine, PlayerRow, Sheet } from "./PhoneParts.js";

const draw = (what: ReactElement) => renderToStaticMarkup(<LookOf theme="city">{what}</LookOf>);
const words = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

const game = createGame({
  players: ["Ann", "Bob", "Cat"].map((name, i) => ({ id: name.toLowerCase(), name, color: PLAYER_COLORS[i]!.value })),
  seed: "phone",
});

/** A window as wide and high as given, worked with a finger or a mouse, as `matchMedia` sees it. */
function windowOf(width: number, height: number, touch = true) {
  const matches = (query: string) =>
    query.split(",").some((part) => {
      // Every condition of one part must hold, as in CSS.
      const ratio = /max-aspect-ratio:\s*(\d+)\/(\d+)/.exec(part);
      const high = /max-height:\s*(\d+)px/.exec(part);
      const wide = /max-width:\s*(\d+)px/.exec(part);
      if (part.includes("pointer: fine") && touch) return false;
      if (!ratio && !high && !wide) return false;
      return (!ratio || width / height <= Number(ratio[1]) / Number(ratio[2])) && (!high || height <= Number(high[1])) && (!wide || width <= Number(wide[1]));
    });
  vi.stubGlobal("window", { matchMedia: (query: string) => ({ matches: matches(query), addEventListener() {}, removeEventListener() {} }) });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the phone layout", () => {
  it("is for a phone held upright or on its side, not for a computer or a tablet, however it is held", () => {
    expect(PHONE_LAYOUT).toContain("max-aspect-ratio");
    for (const [width, height, phone] of [
      [390, 844, true],
      [844, 390, true],
      [360, 640, true],
      [430, 932, true],
      [932, 430, true],
      // Upright with the keyboard up: still a phone.
      [390, 464, true],
      [360, 352, true],
      // Tablets, upright and sideways, and sideways with the keyboard up.
      [744, 1133, false],
      [768, 1024, false],
      [820, 1180, false],
      [1024, 768, false],
      [1180, 450, false],
      [1280, 900, false],
      [1180, 820, false],
    ] as const) {
      windowOf(width, height);
      expect(phoneNow(), `${width} × ${height}`).toBe(phone);
    }
    // A computer's window too short for the panels gets it too, as before (8.4).
    windowOf(1280, 480, false);
    expect(phoneNow()).toBe(true);
    windowOf(1280, 700, false);
    expect(phoneNow()).toBe(false);
  });

  it("shows a game in Model city on a phone, whichever theme it has, and in its own on a computer", () => {
    for (const { id } of THEMES) {
      const Theme = () => <>{useScreenTheme(id)}</>;
      windowOf(390, 844);
      expect(renderToStaticMarkup(<Theme />)).toBe("city");
      windowOf(1280, 900);
      expect(renderToStaticMarkup(<Theme />)).toBe(id);
    }
  });
});

describe("the players along the top", () => {
  it("show each player's name and money in turn order, and the screen's own player as You", () => {
    const view: GameState = structuredClone(game);
    view.players[1]!.cash = 980;
    expect(words(draw(<PlayerRow view={view} me="cat" onOpen={() => {}} />))).toBe("Ann $1,500 Bob $980 You $1,500");
  });

  it("mark whose turn it is, and are buttons that open a player's properties", () => {
    const html = draw(<PlayerRow view={game} me={null} onOpen={() => {}} />);
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).toMatch(/phone-player--current"[^>]*aria-current="step"/);
    expect(html.match(/<button/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Bob: $1,500. Show their properties"');
  });

  it("show money owed as less than nothing", () => {
    const view: GameState = structuredClone(game);
    view.players[0]!.cash = 10;
    view.debts = [{ from: "ann", to: "bob", amount: 40, reason: "rent" }];
    expect(draw(<PlayerRow view={view} me={null} onOpen={() => {}} />)).toContain("phone-player__cash--negative");
  });
});

describe("the news under the board", () => {
  const entry = (id: number, text: string, turn?: number): LogEntry => ({ id, text, color: game.players[1]!.color, turn });

  it("tells the newest thing that happened, by whom, and not whose turn it is (the board says that)", () => {
    const log = [entry(3, "Bob's turn", 2), entry(2, "Bob bought Coral Bay for $100"), entry(1, "Ann's turn", 1)];
    const html = draw(<NewsLine log={log} view={game} />);
    expect(words(html)).toBe("Bob bought Coral Bay for $100");
    expect(html).toContain('class="portrait"');
  });

  it("is only the town before anything has happened", () => {
    expect(words(draw(<NewsLine log={[entry(1, "Ann's turn", 1)]} view={game} />))).toBe("");
  });
});

describe("a sheet", () => {
  it("has a title, a handle and a close button, and what it holds", () => {
    const html = draw(
      <Sheet title="Trade" onClose={() => {}}>
        <p>Inside</p>
      </Sheet>,
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-label="Trade"');
    expect(html).toContain("sheet__handle");
    expect(html).toContain('aria-label="Close"');
    expect(words(html)).toBe("Trade Inside");
  });

  it("shows the trades without a drawer, and says when there are none", () => {
    const html = draw(<OffersPanel view={game} news={[]} onDismissNews={() => {}} waitReason={null} onOpen={() => {}} onWithdraw={() => {}} inSheet />);
    expect(html).not.toContain("offers__toggle");
    expect(words(html)).toBe("No offers waiting.");
  });
});

/** The action bar on a phone or a computer: every button's words, and the line under them. */
function barOf(state: GameState, { phone = true, busy = false } = {}) {
  return draw(
    <ActionBar
      state={state}
      available={busy ? [] : availableActions(state, "ann").filter(isTurnActionType)}
      busy={busy}
      rolling={busy}
      readingCard={false}
      dialogOpen={false}
      color="#f00"
      onAct={() => {}}
      onBlocked={() => {}}
      nudge={0}
      phone={phone}
    />,
  );
}

describe("the end of a turn on a phone", () => {
  const ended = { ...game, turn: { ...game.turn, stage: { type: "awaitingEndTurn" as const } } };

  it("has no End turn button (the turn passes by itself) and no line; a computer has both", () => {
    expect(availableActions(ended, "ann")).toContain("endTurn");
    expect(words(barOf(ended))).toBe("");
    expect(words(barOf(ended, { phone: false }))).toContain("End turn");
    expect(barOf(ended, { phone: false })).toContain("next-step");
  });

  it("still shows End turn faded, with what to do, while the player owes", () => {
    const owing: GameState = structuredClone(ended);
    owing.players[0]!.cash = 0;
    owing.debts = [{ from: "ann", to: "bob", amount: 30, reason: "rent" }];
    const html = barOf(owing);
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain("next-step--owing");
  });

  it("shows nothing while the dice roll and the piece moves; a computer says Rolling…", () => {
    expect(words(barOf(game, { busy: true }))).toBe("");
    expect(words(barOf(game, { busy: true, phone: false }))).toBe("Rolling…");
  });
});

describe("tap to roll", () => {
  it("makes the dice a button only when they can be rolled", () => {
    expect(renderToStaticMarkup(<Dice dice={[1, 2]} tumble={null} onTap={() => {}} />)).toMatch(/^<button[^>]*class="dice dice--tap"[^>]*aria-label="Roll the dice"/);
    expect(renderToStaticMarkup(<Dice dice={[1, 2]} tumble={null} />)).toMatch(/^<div class="dice">/);
  });

  it("says Tap to roll with a hand on a phone, and has no key to press", () => {
    const bar = (phone: boolean) =>
      draw(
        <ActionBar
          state={game}
          available={availableActions(game, "ann").filter(isTurnActionType)}
          busy={false}
          rolling={false}
          readingCard={false}
          dialogOpen={false}
          color="#f00"
          onAct={() => {}}
          onBlocked={() => {}}
          nudge={0}
          phone={phone}
        />,
      );
    expect(bar(true)).toContain("roll-button--tap");
    expect(words(bar(true))).toContain("Tap to roll");
    expect(bar(true)).not.toContain("<kbd");
    expect(words(bar(false))).not.toContain("Tap to roll");
    expect(bar(false)).toContain("<kbd");
  });
});

describe("a bot's pill", () => {
  const withBot = createGame({
    players: [
      { id: "ann", name: "Ann", color: PLAYER_COLORS[0]!.value },
      { id: "nimal", name: "Nimal", color: PLAYER_COLORS[1]!.value, bot: true },
    ],
    seed: "phone-bot",
  });

  it("carries the robot inside its name, which the narrow pills of five or six players hide: the robot stays as a badge", () => {
    const html = draw(<PlayerRow view={withBot} me="ann" onOpen={() => {}} />);
    expect(html.match(/aria-label="Computer player"/g)).toHaveLength(1);
    // The robot is in the name's own span, apart from the words, so the narrow layout can keep it and drop the words.
    expect(html).toMatch(/phone-player__name"><span[^>]*bot-mark[\s\S]*?<\/span><span class="phone-player__text">Nimal<\/span>/);
    expect(html).toContain("Nimal (computer player)");
    expect(draw(<PlayerRow view={game} me="ann" onOpen={() => {}} />)).not.toContain("Computer player");
  });
});

describe("a player who doesn't play", () => {
  const kick = { playerId: "ann", votes: 1, needed: 2, voted: false, canVote: true, vote: () => {} };

  it("is told themselves, with no button", () => {
    const html = draw(<KickWords kick={{ ...kick, canVote: false }} name={null} />);
    expect(words(html)).toBe("The others can vote to kick you: play to stop it · 1 of 2 agree");
    expect(html).toContain('role="alert"');
    expect(html).not.toContain("<button");
  });

  it("the others can vote out, once", () => {
    expect(words(draw(<KickWords kick={kick} name="Ann" />))).toBe("Ann hasn’t played for a while · 1 of 2 agree Kick");
    expect(words(draw(<KickWords kick={{ ...kick, voted: true, canVote: false }} name="Ann" />))).toMatch(/You voted$/);
  });
});

it("a sheet keeps what waits for the player at its foot, under what scrolls", () => {
  const html = draw(<Sheet title="Menu" onClose={() => {}} foot={<button type="button">End turn</button>}>words</Sheet>);
  expect(html.indexOf("sheet__foot")).toBeGreaterThan(html.indexOf("words"));
  expect(draw(<Sheet title="Menu" onClose={() => {}}>words</Sheet>)).not.toContain("sheet__foot");
});
