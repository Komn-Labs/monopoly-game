import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createGame, tileNamed, type GameState } from "@game/shared";
import { turnHeading, waitingLine, wayOut } from "../game/turnText.js";
import { NOBODY, type Viewer } from "../game/viewer.js";
import { GameMenu } from "./GameMenu.js";

const game = createGame({
  players: [
    { id: "a", name: "Ann", color: "#f00" },
    { id: "b", name: "Bob", color: "#00f" },
    { id: "c", name: "Cal", color: "#0f0" },
  ],
  seed: "menu",
});
const changed = (change: (state: GameState) => void): GameState => {
  const state: GameState = JSON.parse(JSON.stringify(game));
  change(state);
  return state;
};
/** Ann owes $30 on her turn and owns a tile to raise it from. */
const owing = (to: string) =>
  changed((state) => {
    state.players[0]!.cash = 0;
    state.debts = [{ from: "a", to, amount: 30, reason: "card" }];
    state.properties[tileNamed("Mudbrook")]!.owner = "a";
  });
const out = changed((state) => void (state.players[1]!.bankrupt = true));
const won = changed((state) => void (state.status = "finished"));

const way = (state: GameState, me: Viewer, busy = false, watching = false) => wayOut(state, state, me, { busy, watching });

describe("the way out of a game", () => {
  it("is bankruptcy on the player's own turn", () => {
    expect(way(game, "a")).toEqual({ kind: "bankruptcy", blocked: null, owing: false });
    expect(way(game, null)).toEqual({ kind: "bankruptcy", blocked: null, owing: false });
  });

  it("waits for the player's turn, and for a move to finish, and says so", () => {
    expect(way(game, "b")).toMatchObject({ kind: "bankruptcy", blocked: "It’s Ann’s turn. You can declare bankruptcy on your own turn." });
    expect(way(game, "a", true)).toMatchObject({ blocked: "Wait for the move to finish." });
  });

  it("is open at once when the bank is owed", () => {
    expect(way(owing("bank"), "a")).toMatchObject({ blocked: null });
  });

  it("gives the engine's reason while a player is owed and there is something to sell", () => {
    expect(way(owing("b"), "a")).toMatchObject({ blocked: "You owe Bob: sell your houses and mortgage your tiles first", owing: true });
  });

  it("is leaving only for a player who is out, a watcher, or once the game is over", () => {
    expect(way(out, "b")).toEqual({ kind: "leave", label: "Leave game" });
    expect(way(out, "a")).toMatchObject({ kind: "bankruptcy" });
    expect(way(game, NOBODY, false, true)).toEqual({ kind: "leave", label: "Stop watching" });
    expect(way(won, "c")).toEqual({ kind: "leave", label: "Leave game" });
    expect(way(won, null)).toBeNull();
  });
});

describe("whose turn it is, as this screen's player reads it", () => {
  const jailed = changed((state) => void (state.players[0]!.inJail = true));
  it("speaks to the player on turn, and names them to everyone else", () => {
    expect(turnHeading(game, "a")).toBe("Your turn");
    expect(turnHeading(game, "b")).toBe("Ann’s turn");
    expect(turnHeading(game, null)).toBe("Ann’s turn");
    expect(turnHeading(jailed, "a")).toBe("You are in jail");
    expect(turnHeading(jailed, "b")).toBe("Ann is in jail");
    expect(turnHeading(won, "a")).toBe("You win the game");
    expect(turnHeading(won, "b")).toBe("Ann wins the game");
  });

  it("tells a player who is out that they can stay or leave", () => {
    expect(waitingLine(game, "b")).toBe("Waiting for Ann…");
    expect(waitingLine(out, "b")).toContain("You are out of the game");
    expect(waitingLine(out, "c")).toBe("Waiting for Ann…");
  });
});

describe("the buttons over the players", () => {
  const html = (state: GameState, me: Viewer) =>
    renderToStaticMarkup(
      <GameMenu state={state} view={state} me={me} busy={false} sound onSound={() => {}} onAsk={() => {}} onBlocked={() => {}} onLeave={() => {}} />,
    );

  it("online has no way to leave but bankruptcy, until the player is out", () => {
    expect(html(game, "b")).toContain("Declare bankruptcy");
    expect(html(game, "b")).toContain("bankrupt-link--blocked");
    expect(html(game, "b")).not.toMatch(/Leave game|New game/);
    expect(html(out, "b")).toContain("Leave game");
    expect(html(out, "b")).not.toContain("Declare bankruptcy");
  });

  it("on one screen offers a new game too", () => {
    expect(html(game, null)).toContain("New game");
    expect(html(game, null)).not.toContain("bankrupt-link--blocked");
  });

  it("on one screen leads to the home page: an iPhone's installed game has no Back", () => {
    expect(html(game, null)).toContain("Home page");
    expect(html(game, "a")).not.toContain("Home page");
  });
});
