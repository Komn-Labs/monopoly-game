import { describe, expect, it } from "vitest";
import { createGame, tileNamed, type GameState } from "@game/shared";
import { actionLabel, jailAttempt, jailPrompt } from "./actionLabels.js";

const game = createGame({
  players: [
    { id: "a", name: "Ann", color: "#f00" },
    { id: "b", name: "Bob", color: "#00f" },
  ],
  seed: "labels",
});
const ann = game.players[0]!;
const jailed = (jailTurns: number): GameState => ({
  ...game,
  players: game.players.map((p) => (p.id === "a" ? { ...p, inJail: true, jailTurns } : p)),
});

describe("actionLabel", () => {
  it("names each action", () => {
    expect(actionLabel("roll", game)).toBe("Roll dice");
    expect(actionLabel("decline", game)).toBe("Don’t buy");
    expect(actionLabel("payJailFine", game)).toBe("Pay $50 fine");
    expect(actionLabel("useJailCard", game)).toBe("Use jail card");
    expect(actionLabel("endTurn", game)).toBe("End turn");
  });

  it("calls rolling in jail a roll for doubles", () => {
    expect(actionLabel("roll", jailed(0))).toBe("Roll for doubles");
  });

  it("puts the price on Buy", () => {
    const buying: GameState = {
      ...game,
      turn: { ...game.turn, stage: { type: "awaitingBuyDecision", tileIndex: tileNamed("Royal Heights") } },
    };
    expect(actionLabel("buy", buying)).toBe("Buy for $400");
  });
});

describe("jail attempts", () => {
  it("counts the next roll, from 1 to 3", () => {
    expect(jailAttempt({ ...ann, inJail: true, jailTurns: 0 })).toBe(1);
    expect(jailAttempt({ ...ann, inJail: true, jailTurns: 2 })).toBe(3);
  });

  it("explains the choice, and warns on the last try", () => {
    expect(jailPrompt({ ...ann, inJail: true, jailTurns: 1 })).toBe(
      "Attempt 2 of 3: roll doubles to get out, or pay the fine first.",
    );
    expect(jailPrompt({ ...ann, inJail: true, jailTurns: 2 })).toBe(
      "Last try (3 of 3): if it isn't doubles, you pay the $50 fine and move anyway.",
    );
  });
});
