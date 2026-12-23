/** The way out of a game, on a screen shared by several people with a computer player in the game. */
import { describe, expect, it } from "vitest";
import { createGame } from "@game/shared";
import { wayOut } from "./turnText.js";

const game = () =>
  createGame({
    players: [
      { id: "a", name: "Ann", color: "#f00" },
      { id: "b", name: "Ben", color: "#00f" },
      { id: "c", name: "Nimal", color: "#0f0", bot: true },
    ],
    seed: "way-out",
  });

describe("declaring bankruptcy on a shared screen", () => {
  it("is open to the person whose turn it is", () => {
    const state = game();
    expect(wayOut(state, state, null, { busy: false })).toMatchObject({ kind: "bankruptcy", blocked: null });
  });

  it("is not open on a computer player's turn: nobody declares for it", () => {
    const state = game();
    state.currentPlayerIndex = 2;
    const way = wayOut(state, state, null, { busy: false });
    expect(way).toMatchObject({ kind: "bankruptcy" });
    expect(way && "blocked" in way && way.blocked).toContain("a computer player");
  });
});
